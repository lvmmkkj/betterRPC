/*
 * BetterRPC, a Vencord plugin
 * Copyright (c) 2026 lucas.vmm
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import {
    ApplicationAssetUtils,
    ChannelStore,
    FluxDispatcher,
    GuildStore,
    PresenceStore,
    RelationshipStore,
    RunningGameStore,
    SelectedChannelStore,
    SelectedGuildStore,
    SpotifyStore,
    UserStore,
    useState
} from "@webpack/common";

export const AUTHOR = { name: "lucas.vmm", id: 418195992605884427n };

const logger = new Logger("BetterRPC");
const SOCKET = "BetterRPC";
const TICK_MS = 5_000;

interface Preset {
    id: string;
    enabled: boolean;
    type: number;
    name: string;
    details: string;
    state: string;
    largeImage: string;
    largeText: string;
    smallImage: string;
    smallText: string;
    b1Text: string;
    b1URL: string;
    b2Text: string;
    b2URL: string;
    seconds: number;
}

const TYPES: [number, string][] = [[0, "Playing"], [2, "Listening to"], [3, "Watching"], [5, "Competing in"]];

const TEXT_PLACEHOLDERS: [string, string][] = [
    ["{time}", "current time (14:32)"],
    ["{date}", "today's date"],
    ["{server}", "server you're looking at"],
    ["{channel}", "channel you're looking at"],
    ["{voice}", "voice channel you're in"],
    ["{friends}", "friends online"],
    ["{servers}", "how many servers you're in"],
    ["{song}", "Spotify song playing"],
    ["{artist}", "Spotify artist"],
    ["{uptime}", "time since Discord opened"],
    ["{username}", "your display name"]
];

const IMAGE_PLACEHOLDERS: [string, string][] = [
    ["{avatar}", "your avatar"],
    ["{servericon}", "icon of the server you're looking at"],
    ["{cover}", "Spotify album cover"]
];

const newId = () => Math.random().toString(36).slice(2, 10);

function blank(p: Partial<Preset> = {}): Preset {
    return {
        id: newId(), enabled: true, type: 0, name: "Discord", details: "", state: "",
        largeImage: "", largeText: "", smallImage: "", smallText: "",
        b1Text: "", b1URL: "", b2Text: "", b2URL: "", seconds: 0, ...p
    };
}

const DEFAULT_PRESETS: Preset[] = [
    blank({ details: "Chilling in {server}", state: "{friends} friends online", largeImage: "{servericon}", smallImage: "{avatar}", smallText: "{username}" }),
    blank({ type: 2, name: "Spotify", details: "{song}", state: "by {artist}", largeImage: "{cover}" }),
    blank({ details: "In {servers} servers", state: "Online for {uptime}", largeImage: "{avatar}" })
];

let startedAt = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
let lastSent = "";
let currentId = "";
let switchedAt = 0;
let pinnedId = "";
const assetCache = new Map<string, string>();

function duration(ms: number) {
    const m = Math.floor(ms / 60_000);
    const h = Math.floor(m / 60);
    return h ? `${h}h ${m % 60}m` : `${m}m`;
}

function context() {
    const guild = GuildStore.getGuild(SelectedGuildStore.getGuildId() ?? "");
    return {
        guild,
        channel: ChannelStore.getChannel(SelectedChannelStore.getChannelId() ?? ""),
        voice: ChannelStore.getChannel(SelectedChannelStore.getVoiceChannelId() ?? ""),
        track: SpotifyStore.getTrack() as any,
        me: UserStore.getCurrentUser() as any
    };
}

export function fill(text: string) {
    if (!text) return "";
    const { guild, channel, voice, track, me } = context();
    const values: Record<string, () => string> = {
        "{time}": () => new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
        "{date}": () => new Date().toLocaleDateString(),
        "{server}": () => guild?.name ?? "DMs",
        "{channel}": () => channel?.name ?? "a chat",
        "{voice}": () => voice?.name ?? "no call",
        "{friends}": () => String(RelationshipStore.getFriendIDs().filter(id => PresenceStore.getStatus(id) !== "offline").length),
        "{servers}": () => String(GuildStore.getGuildCount()),
        "{song}": () => track?.name ?? "nothing",
        "{artist}": () => track?.artists?.map((a: any) => a.name).join(", ") || "nobody",
        "{uptime}": () => duration(Date.now() - startedAt),
        "{username}": () => me?.globalName ?? me?.username ?? ""
    };
    return text.replace(/\{\w+\}/g, key => values[key]?.() ?? key).slice(0, 128);
}

export function imageURL(raw: string) {
    const v = raw.trim();
    if (!v) return "";
    const { guild, track, me } = context();
    if (v === "{avatar}") return me?.getAvatarURL?.(undefined, 512, true) ?? "";
    if (v === "{servericon}") return (guild as any)?.getIconURL?.(512, true) ?? "";
    if (v === "{cover}") return track?.album?.image?.url ?? "";
    return /^https?:\/\//.test(v) ? v : "";
}

export function loadPresets(): Preset[] {
    try {
        const list = JSON.parse(settings.store.presetsJson || "null");
        if (Array.isArray(list)) return list.map(p => blank(p));
    } catch { }

    // migrate the old "name | details | state" format
    const old = (settings.store.presets ?? "").split("\n").map(l => l.trim()).filter(Boolean);
    if (!old.length) return DEFAULT_PRESETS;
    return old.map(line => {
        const [name, details, state] = line.split("|").map(p => p.trim());
        return blank({
            name, details, state,
            type: Number(settings.store.activityType ?? 0),
            largeImage: settings.store.imageURL ?? "", largeText: settings.store.imageText ?? "",
            b1Text: settings.store.buttonText ?? "", b1URL: settings.store.buttonURL ?? ""
        });
    });
}

function savePresets(list: Preset[]) {
    settings.store.presetsJson = JSON.stringify(list);
    lastSent = "";
    void update();
}

async function asset(appId: string, url: string) {
    if (!url) return undefined;
    if (!assetCache.has(url)) assetCache.set(url, (await ApplicationAssetUtils.fetchAssetIds(appId, [url]))[0]);
    return assetCache.get(url);
}

function dispatch(activity: any) {
    const key = JSON.stringify(activity);
    if (key === lastSent) return;
    lastSent = key;
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET, activity });
}

const secondsOf = (p: Preset) => Math.max(15, p.seconds || settings.store.rotateSeconds);

function pick(list: Preset[]) {
    const now = Date.now();
    if (pinnedId) {
        const p = list.find(x => x.id === pinnedId);
        if (p) return p;
        pinnedId = "";
    }
    let current = list.find(x => x.id === currentId);
    if (!current || now - switchedAt >= secondsOf(current) * 1000) {
        const i = current ? list.indexOf(current) : -1;
        let next = (i + 1) % list.length;
        if (settings.store.shuffle && list.length > 1) {
            do next = Math.floor(Math.random() * list.length); while (next === i);
        }
        current = list[next];
        currentId = current.id;
        switchedAt = now;
    }
    return current;
}

async function update() {
    try {
        const list = loadPresets().filter(p => p.enabled && p.name.trim());
        if (!list.length || (settings.store.pauseWhileGaming && RunningGameStore.getVisibleGame())) {
            dispatch(null);
            return;
        }

        const p = pick(list);
        const appId = settings.store.appID || "0";
        const activity: any = {
            application_id: appId,
            name: fill(p.name),
            details: fill(p.details) || undefined,
            state: fill(p.state) || undefined,
            type: p.type,
            flags: 1
        };

        if (settings.store.timestamps === "session") activity.timestamps = { start: startedAt };
        else if (settings.store.timestamps === "preset") activity.timestamps = { start: switchedAt };

        const large = imageURL(p.largeImage);
        const small = imageURL(p.smallImage);
        if (large || small) {
            activity.assets = {
                large_image: await asset(appId, large),
                large_text: fill(p.largeText) || undefined,
                small_image: await asset(appId, small),
                small_text: fill(p.smallText) || undefined
            };
        }

        const buttons = [[p.b1Text, p.b1URL], [p.b2Text, p.b2URL]].filter(([t, u]) => t && /^https?:\/\//.test(u));
        if (buttons.length) {
            activity.buttons = buttons.map(([t]) => fill(t).slice(0, 32));
            activity.metadata = { button_urls: buttons.map(([, u]) => u) };
        }

        dispatch(activity);
    } catch (e) {
        logger.error("Failed to update presence", e);
    }
}

function Field({ label, value, onChange, placeholder, wide }: { label: string; value: string; onChange(v: string): void; placeholder?: string; wide?: boolean; }) {
    return (
        <label className={`vc-brpc-field${wide ? " vc-brpc-wide" : ""}`}>
            <span>{label}</span>
            <input className="vc-brpc-input" value={value} placeholder={placeholder} onChange={e => onChange(e.currentTarget.value)} />
        </label>
    );
}

function Preview({ p }: { p: Preset; }) {
    const large = imageURL(p.largeImage);
    const small = imageURL(p.smallImage);
    const verb = TYPES.find(([t]) => t === p.type)?.[1] ?? "Playing";
    const buttons = [p.b1Text, p.b2Text].filter(Boolean);
    return (
        <div className="vc-brpc-preview">
            <div className="vc-brpc-preview-head">{verb.toUpperCase()}</div>
            <div className="vc-brpc-preview-body">
                {(large || small) && (
                    <div className="vc-brpc-preview-art">
                        {large ? <img src={large} alt="" title={fill(p.largeText)} /> : <div className="vc-brpc-preview-empty" />}
                        {small && <img className="vc-brpc-preview-small" src={small} alt="" title={fill(p.smallText)} />}
                    </div>
                )}
                <div className="vc-brpc-preview-text">
                    <b>{fill(p.name) || "Name"}</b>
                    {p.details && <span>{fill(p.details)}</span>}
                    {p.state && <span>{fill(p.state)}</span>}
                </div>
            </div>
            {buttons.map(b => <div key={b} className="vc-brpc-preview-button">{fill(b)}</div>)}
        </div>
    );
}

function PresetCard({ p, i, total, open, onToggle, onChange, onMove, onCopy, onDelete }: {
    p: Preset; i: number; total: number; open: boolean;
    onToggle(): void; onChange(p: Preset): void; onMove(d: number): void; onCopy(): void; onDelete(): void;
}) {
    const set = (k: keyof Preset) => (v: any) => onChange({ ...p, [k]: v });
    const [, force] = useState(0);
    const pinned = pinnedId === p.id;
    const live = !pinnedId && currentId === p.id;

    return (
        <div className={`vc-brpc-card${p.enabled ? "" : " vc-brpc-off"}`}>
            <div className="vc-brpc-card-head">
                <input type="checkbox" checked={p.enabled} title="Use this status" onChange={e => set("enabled")(e.currentTarget.checked)} />
                <button className="vc-brpc-title" onClick={onToggle}>
                    {open ? "▾" : "▸"} {fill(p.details) || fill(p.name) || `Status ${i + 1}`}
                    {live && <span className="vc-brpc-badge">live</span>}
                    {pinned && <span className="vc-brpc-badge">pinned</span>}
                </button>
                <button className="vc-brpc-icon" title={pinned ? "Unpin (go back to rotating)" : "Show only this one now"} onClick={() => {
                    pinnedId = pinned ? "" : p.id;
                    lastSent = "";
                    void update();
                    force(x => x + 1);
                }}>{pinned ? "⏸" : "📌"}</button>
                <button className="vc-brpc-icon" disabled={i === 0} title="Move up" onClick={() => onMove(-1)}>▲</button>
                <button className="vc-brpc-icon" disabled={i === total - 1} title="Move down" onClick={() => onMove(1)}>▼</button>
                <button className="vc-brpc-icon" title="Duplicate" onClick={onCopy}>⧉</button>
                <button className="vc-brpc-icon vc-brpc-danger" title="Delete" onClick={onDelete}>✕</button>
            </div>

            {open && (
                <div className="vc-brpc-card-body">
                    <div className="vc-brpc-grid">
                        <label className="vc-brpc-field">
                            <span>Type</span>
                            <select className="vc-brpc-input" value={p.type} onChange={e => set("type")(Number(e.currentTarget.value))}>
                                {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                        </label>
                        <Field label="Name (game/app)" value={p.name} onChange={set("name")} placeholder="Discord" />
                        <Field label="First line" value={p.details} onChange={set("details")} placeholder="Chilling in {server}" wide />
                        <Field label="Second line" value={p.state} onChange={set("state")} placeholder="{friends} friends online" wide />
                        <Field label="Big image (URL or {avatar})" value={p.largeImage} onChange={set("largeImage")} placeholder="https://... or {cover}" />
                        <Field label="Big image hover text" value={p.largeText} onChange={set("largeText")} />
                        <Field label="Small image (URL or {avatar})" value={p.smallImage} onChange={set("smallImage")} placeholder="{avatar}" />
                        <Field label="Small image hover text" value={p.smallText} onChange={set("smallText")} />
                        <Field label="Button 1 text" value={p.b1Text} onChange={set("b1Text")} />
                        <Field label="Button 1 link" value={p.b1URL} onChange={set("b1URL")} placeholder="https://..." />
                        <Field label="Button 2 text" value={p.b2Text} onChange={set("b2Text")} />
                        <Field label="Button 2 link" value={p.b2URL} onChange={set("b2URL")} placeholder="https://..." />
                        <label className="vc-brpc-field">
                            <span>Seconds on screen (0 = default)</span>
                            <input className="vc-brpc-input" type="number" min={0} value={p.seconds} onChange={e => set("seconds")(Number(e.currentTarget.value) || 0)} />
                        </label>
                    </div>
                    <Preview p={p} />
                </div>
            )}
        </div>
    );
}

function PresetEditor() {
    const [list, setList] = useState<Preset[]>(loadPresets);
    const [openId, setOpenId] = useState(list[0]?.id ?? "");
    const save = (next: Preset[]) => {
        setList(next);
        savePresets(next);
    };

    return (
        <div className="vc-brpc-editor">
            <p className="vc-brpc-help">Each status has its own images, buttons and time on screen. Enabled ones rotate automatically; 📌 shows one right away.</p>
            {list.map((p, i) => (
                <PresetCard
                    key={p.id} p={p} i={i} total={list.length} open={openId === p.id}
                    onToggle={() => setOpenId(openId === p.id ? "" : p.id)}
                    onChange={np => save(list.map(x => x.id === p.id ? np : x))}
                    onMove={d => {
                        const next = [...list];
                        [next[i], next[i + d]] = [next[i + d], next[i]];
                        save(next);
                    }}
                    onCopy={() => {
                        const copy = { ...p, id: newId() };
                        save([...list.slice(0, i + 1), copy, ...list.slice(i + 1)]);
                        setOpenId(copy.id);
                    }}
                    onDelete={() => save(list.filter(x => x.id !== p.id))}
                />
            ))}
            <div className="vc-brpc-row">
                <button className="vc-brpc-btn" onClick={() => {
                    const p = blank();
                    save([...list, p]);
                    setOpenId(p.id);
                }}>+ Add status</button>
                <button className="vc-brpc-btn vc-brpc-secondary" onClick={() => copyWithToast(JSON.stringify(list, null, 2), "Statuses copied as JSON")}>Export</button>
                <button className="vc-brpc-btn vc-brpc-secondary" onClick={async () => {
                    try {
                        const parsed = JSON.parse(await navigator.clipboard.readText());
                        if (Array.isArray(parsed)) save(parsed.map(x => blank({ ...x, id: newId() })));
                    } catch {
                        logger.warn("Clipboard doesn't contain exported statuses");
                    }
                }}>Import from clipboard</button>
            </div>
            <div className="vc-brpc-chips">
                {TEXT_PLACEHOLDERS.map(([k, d]) => <span key={k} className="vc-brpc-chip" title={d}>{k}</span>)}
                {IMAGE_PLACEHOLDERS.map(([k, d]) => <span key={k} className="vc-brpc-chip vc-brpc-chip-img" title={`Image: ${d}`}>{k}</span>)}
            </div>
            <p className="vc-brpc-help">Hover a placeholder to see what it shows (the blue ones go in image fields). Turn off the built-in CustomRPC plugin so they don't fight. Images may need an Application ID below.</p>
        </div>
    );
}

const settings = definePluginSettings({
    editor: {
        type: OptionType.COMPONENT,
        component: PresetEditor
    },
    presetsJson: {
        type: OptionType.STRING,
        description: "Statuses (edited above)",
        default: "",
        hidden: true
    },
    rotateSeconds: {
        type: OptionType.NUMBER,
        description: "Default seconds before switching to the next status (minimum 15)",
        default: 30
    },
    shuffle: {
        type: OptionType.BOOLEAN,
        description: "Pick the next status at random instead of in order",
        default: false
    },
    timestamps: {
        type: OptionType.SELECT,
        description: "Elapsed time shown on your status",
        options: [
            { label: "Since Discord opened", value: "session", default: true },
            { label: "Since the current status appeared", value: "preset" },
            { label: "Don't show", value: "none" }
        ]
    },
    pauseWhileGaming: {
        type: OptionType.BOOLEAN,
        description: "Hide the custom status while a real game is detected",
        default: true
    },
    appID: {
        type: OptionType.STRING,
        description: "Optional Discord application ID (needed for images on some accounts)",
        default: ""
    },
    // old format, kept only to migrate existing setups
    presets: { type: OptionType.STRING, description: "", default: "", hidden: true },
    activityType: { type: OptionType.STRING, description: "", default: "0", hidden: true },
    imageURL: { type: OptionType.STRING, description: "", default: "", hidden: true },
    imageText: { type: OptionType.STRING, description: "", default: "", hidden: true },
    buttonText: { type: OptionType.STRING, description: "", default: "", hidden: true },
    buttonURL: { type: OptionType.STRING, description: "", default: "", hidden: true }
});

export default definePlugin({
    name: "BetterRPC",
    description: "Rotating custom statuses, each with its own images, buttons and timing, plus live placeholders ({song}, {server}, {avatar}, {cover}...). Pauses while you play a real game.",
    tags: ["Activity", "Customisation"],
    authors: [AUTHOR],
    searchTerms: ["rpc", "rich presence", "custom status", "activity", "rotate"],
    settings,

    commands: [{
        name: "rpcnext",
        description: "BetterRPC: switch to the next status now",
        execute() {
            pinnedId = "";
            switchedAt = 0;
            lastSent = "";
            void update();
        }
    }],

    start() {
        startedAt = Date.now();
        lastSent = "";
        currentId = "";
        pinnedId = "";
        void update();
        timer = setInterval(() => void update(), TICK_MS);
    },

    stop() {
        clearInterval(timer);
        lastSent = "";
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET, activity: null });
    }
});

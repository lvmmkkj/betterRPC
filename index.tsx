/*
 * BetterRPC, a Vencord plugin
 * Copyright (c) 2026 lucas.vmm
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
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
    useState
} from "@webpack/common";

export const AUTHOR = { name: "lucas.vmm", id: 418195992605884427n };

const logger = new Logger("BetterRPC");
const SOCKET = "BetterRPC";
const TICK_MS = 15_000;

const DEFAULT_PRESETS = [
    "Discord | Chilling in {server} | {friends} friends online",
    "Discord | Listening to {song} | {time}",
    "Discord | In {servers} servers | Online for {uptime}"
].join("\n");

const PLACEHOLDERS: [string, string][] = [
    ["{time}", "current time (14:32)"],
    ["{date}", "today's date"],
    ["{server}", "server you're looking at"],
    ["{channel}", "channel you're looking at"],
    ["{voice}", "voice channel you're in"],
    ["{friends}", "friends online"],
    ["{servers}", "how many servers you're in"],
    ["{song}", "Spotify song playing"],
    ["{uptime}", "time since Discord opened"]
];

let startedAt = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
let lastSent = "";
const assetCache = new Map<string, string>();

function duration(ms: number) {
    const m = Math.floor(ms / 60_000);
    const h = Math.floor(m / 60);
    return h ? `${h}h ${m % 60}m` : `${m}m`;
}

function fill(text: string) {
    const guild = GuildStore.getGuild(SelectedGuildStore.getGuildId() ?? "");
    const channel = ChannelStore.getChannel(SelectedChannelStore.getChannelId() ?? "");
    const voice = ChannelStore.getChannel(SelectedChannelStore.getVoiceChannelId() ?? "");
    const track = SpotifyStore.getTrack();
    const values: Record<string, () => string> = {
        "{time}": () => new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
        "{date}": () => new Date().toLocaleDateString(),
        "{server}": () => guild?.name ?? "DMs",
        "{channel}": () => channel?.name ?? "a chat",
        "{voice}": () => voice?.name ?? "no call",
        "{friends}": () => String(RelationshipStore.getFriendIDs().filter(id => PresenceStore.getStatus(id) !== "offline").length),
        "{servers}": () => String(GuildStore.getGuildCount()),
        "{song}": () => track ? `${track.name} - ${track.artists?.[0]?.name ?? ""}`.trim() : "nothing",
        "{uptime}": () => duration(Date.now() - startedAt)
    };
    return text.replace(/\{\w+\}/g, key => values[key]?.() ?? key).slice(0, 128);
}

function presets() {
    return (settings.store.presets ?? "").split("\n").map(l => l.trim()).filter(Boolean);
}

async function asset(appId: string, url: string) {
    if (!assetCache.has(url)) assetCache.set(url, (await ApplicationAssetUtils.fetchAssetIds(appId, [url]))[0]);
    return assetCache.get(url);
}

function dispatch(activity: any) {
    const key = JSON.stringify(activity);
    if (key === lastSent) return;
    lastSent = key;
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET, activity });
}

export function currentPresetIndex() {
    const list = presets();
    if (!list.length) return -1;
    const every = Math.max(15, settings.store.rotateSeconds) * 1000;
    return Math.floor((Date.now() - startedAt) / every) % list.length;
}

async function update() {
    try {
        const list = presets();
        if (!list.length || (settings.store.pauseWhileGaming && RunningGameStore.getVisibleGame())) {
            dispatch(null);
            return;
        }

        const index = currentPresetIndex();
        const [name, details, state] = list[index].split("|").map(p => fill(p.trim()));
        if (!name) return dispatch(null);

        const appId = settings.store.appID || "0";
        const every = Math.max(15, settings.store.rotateSeconds) * 1000;
        const activity: any = {
            application_id: appId,
            name,
            details: details || undefined,
            state: state || undefined,
            type: Number(settings.store.activityType),
            flags: 1
        };

        if (settings.store.timestamps === "session") activity.timestamps = { start: startedAt };
        else if (settings.store.timestamps === "preset") activity.timestamps = { start: startedAt + Math.floor((Date.now() - startedAt) / every) * every };

        if (settings.store.imageURL) {
            activity.assets = { large_image: await asset(appId, settings.store.imageURL), large_text: settings.store.imageText || undefined };
        }
        if (settings.store.buttonText && settings.store.buttonURL) {
            activity.buttons = [settings.store.buttonText];
            activity.metadata = { button_urls: [settings.store.buttonURL] };
        }

        dispatch(activity);
    } catch (e) {
        logger.error("Failed to update presence", e);
    }
}

function PresetEditor() {
    const [value, setValue] = useState(settings.store.presets ?? "");
    return (
        <div className="vc-brpc-editor">
            <p className="vc-brpc-help">One status per line: <code>Game name | first line | second line</code>. They rotate automatically.</p>
            <textarea
                className="vc-brpc-textarea"
                rows={6}
                value={value}
                onChange={e => {
                    setValue(e.currentTarget.value);
                    settings.store.presets = e.currentTarget.value;
                    lastSent = "";
                    void update();
                }}
            />
            <div className="vc-brpc-chips">
                {PLACEHOLDERS.map(([k, d]) => <span key={k} className="vc-brpc-chip" title={d}>{k}</span>)}
            </div>
            <p className="vc-brpc-help">Hover a placeholder to see what it shows. Turn off the built-in CustomRPC plugin so they don't fight.</p>
        </div>
    );
}

const settings = definePluginSettings({
    editor: {
        type: OptionType.COMPONENT,
        component: PresetEditor
    },
    presets: {
        type: OptionType.STRING,
        description: "Statuses (edited above)",
        default: DEFAULT_PRESETS,
        hidden: true
    },
    rotateSeconds: {
        type: OptionType.NUMBER,
        description: "Seconds before switching to the next status (minimum 15)",
        default: 30
    },
    activityType: {
        type: OptionType.SELECT,
        description: "Activity type",
        options: [
            { label: "Playing", value: "0", default: true },
            { label: "Listening to", value: "2" },
            { label: "Watching", value: "3" },
            { label: "Competing in", value: "5" }
        ]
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
    imageURL: {
        type: OptionType.STRING,
        description: "Optional big image URL (https://...)",
        default: ""
    },
    imageText: {
        type: OptionType.STRING,
        description: "Text when hovering the image",
        default: ""
    },
    buttonText: {
        type: OptionType.STRING,
        description: "Optional button text (others see it on your profile)",
        default: ""
    },
    buttonURL: {
        type: OptionType.STRING,
        description: "Button link (https://...)",
        default: ""
    }
});

export default definePlugin({
    name: "BetterRPC",
    description: "Rotating custom status with live placeholders ({song}, {server}, {friends}, {time}...) that pauses while you play a real game.",
    tags: ["Activity", "Customisation"],
    authors: [AUTHOR],
    searchTerms: ["rpc", "rich presence", "custom status", "activity", "rotate"],
    settings,

    start() {
        startedAt = Date.now();
        lastSent = "";
        void update();
        timer = setInterval(() => void update(), TICK_MS);
    },

    stop() {
        clearInterval(timer);
        lastSent = "";
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: SOCKET, activity: null });
    }
});

// Transparent backgrounds against the xair-client emulator (invented names, synthetic music): which
// keys and dials let the background through and which keep their colour. Touches no real mixer.
// Writes <outDir>/transparent/ (snapshots, and the pictures as SVG).
//   node tools/sd-sim/transparent.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { XAirEmulator } from "xair-client/emulator";
import { startSim } from "./sim.mjs";

const out = path.resolve(process.argv[2] ?? "sim-out", "transparent");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const emu = new XAirEmulator({
    model: "XR12",
    values: {
        "/ch/01/config/name": ["Vocals"], "/ch/01/config/color": [5], "/ch/01/mix/fader": [0.6625],
        "/ch/02/config/name": ["Guitar"], "/ch/02/config/color": [1], "/ch/02/mix/on": [0],
        "/ch/03/config/name": ["Sonos"], "/ch/03/config/color": [3], "/config/chlink/3-4": [1],
        "/ch/05/config/name": ["Keys"], "/ch/05/config/color": [12],
        "/ch/06/grp/mute": [1], "/config/mute/1": [1],
    },
    meters: (bank, t) => Array.from({ length: bank === 1 ? 40 : 16 }, (_, i) => -30 + 20 * Math.sin(t / 300 + i)),
});
const port = await emu.start();
const sim = await startSim({ language: "de", globalSettings: { mixerHost: `127.0.0.1:${port}` } });
try {
    const key = (action, settings, column, row) => sim.add(action, settings, { column, row });
    const meter = key("channel-key", { strip: "ch:3", look: "meter" }, 0, 0);
    const colour = key("channel-key", { strip: "ch:1", thinMeter: true }, 1, 0);
    const muted = key("channel-key", { strip: "ch:2" }, 2, 0);
    const inverted = key("channel-key", { strip: "ch:5" }, 3, 0);
    const groupOn = key("mute-group-key", { group: "1", title: "Band" }, 0, 1);
    const groupOff = key("mute-group-key", { group: "2" }, 1, 1);
    const snapshot = key("snapshot-key", { snapshot: "1" }, 2, 1);
    const dial = (settings, column) => sim.add("fader-dial", { strip: "ch:1", stripBackground: "transparent", ...settings }, { column, controller: "Encoder" });
    const dials = { digital: dial({ strip: "ch:3" }, 0), ring: dial({ style: "ring" }, 1), pie: dial({ style: "pie" }, 2), classic: dial({ style: "classic" }, 3) };
    await sim.sleep(3000);

    const decode = (uri) => Buffer.from(String(uri).split(",")[1], "base64").toString();
    const svg = (id) => decode(sim.state.slots.get(id).image);
    const strip = (id) => decode(sim.state.slots.get(id).feedback["full-canvas"]);
    const plain = { meter, inverted, groupOff, snapshot };
    const filled = { colour, muted, groupOn };
    const shadow = (id) => svg(id).includes("key-shadow");
    const ground = (id) => /<rect width="144" height="144" rx="14" fill="#101010"\/>/.test(svg(id));
    const all = (keys, fn) => Object.values(keys).every(fn);
    const list = (keys, fn) => Object.entries(keys).map(([n, id]) => `${n} ${fn(id)}`).join(", ");
    check("keys are black by default", all(plain, ground) && !all(filled, shadow), list(plain, ground));
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "transparent" });
    await sim.sleep(400);
    check("transparent: dark keys lose their ground and get a shadow", all(plain, (k) => !ground(k) && shadow(k)), list(plain, shadow));
    check("scribble strip, muted channel and active group keep their colour", !Object.values(filled).some(shadow), list(filled, shadow));
    const dark = (id) => /height="100" fill="(#0a0a0a|#141210)"\/>/.test(strip(id));
    check("dials: digital, ring and pie without a ground, classic with its case", !dark(dials.digital) && !dark(dials.ring) && !dark(dials.pie) && dark(dials.classic), list(dials, dark));
    await sim.snapshot(out, "01-transparent");
    fs.mkdirSync(path.join(out, "svg"), { recursive: true });
    for (const [n, id] of Object.entries({ ...plain, ...filled })) fs.writeFileSync(path.join(out, "svg", `key-${n}.svg`), svg(id));
    for (const [n, id] of Object.entries(dials)) fs.writeFileSync(path.join(out, "svg", `dial-${n}.svg`), strip(id));

    sim.press(snapshot);
    await sim.sleep(500);
    check("a snapshot waiting for the second press pulses in full colour", svg(snapshot).includes("#FFDD00") && !shadow(snapshot));
    sim.press(colour);
    await sim.sleep(400);
    check("a press still works", emu.values.get("/ch/01/mix/on")?.[0] === 0);
    sim.setSettings(dials.ring, { strip: "ch:1", style: "ring" });
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "black" });
    await sim.sleep(2500);
    check("and black again", all(plain, ground) && dark(dials.ring), list(plain, ground));
} catch (e) {
    check(String(e), false);
} finally {
    await sim.stop();
    emu.stop();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);

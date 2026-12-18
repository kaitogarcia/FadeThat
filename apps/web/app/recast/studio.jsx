"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API = "/api/recast";
const media = (id) => `${API}/media/${id}`;

// THE clip list. Fixed clips, "Clips to recast" and the run cards all read from it: add a clip here only.
// sec = length of the source fed to Higgsfield (price scales with it); shape a = square take, b = 9:16 take.
const CLIPS = [
  { id: "A", name: "snap", src: media("clip-A"), title: "Locket #3, open Locket, snap", meta: "0.93 s, 720×720 at 720p", sec: 4, shape: "a" },
  { id: "B", name: "hook selfie", src: media("clip-B"), title: "Locket mom #10, hook selfie", meta: "2.33 s, caption kept, 720p", sec: 4, shape: "b" },
  { id: "C", name: "live selfie", src: media("cf892683e6d944b0f62f32f2ee6362a2"), title: "Locket clone #1, live selfie", meta: "4.00 s, caption kept, 720p", sec: 4, shape: "b" },
  { id: "D", name: "hook reaction", src: media("clip-D"), title: "Locket bf reel, hook reaction", meta: "4.43 s, caption kept, 576×1024", sec: 4.43, shape: "b" },
  { id: "E", name: "face hook", src: media("be7ed5e1747b96e3df20cafd0ed80a52"), title: "Mom-sends-me reel, face hook", meta: "2.27 s, caption in source, 1080×1920", sec: 4.53, shape: "b" },
  { id: "F", name: "car seat (image)", kind: "image", src: media("102b741549a08c7022fcc8076cef6335"), title: "Car seat selfie, Locket photo", meta: 'still image, 583×583, "i miss you sweetie" bubble', sec: 4, shape: "a" },
  { id: "G", name: "heart hand (image)", kind: "image", src: media("b9237396c268b3f9d375bcedf3647138"), title: "Heart-hand kitchen selfie, Locket photo", meta: 'still image, 561×566, "hi sweet girl" bubble', sec: 4, shape: "a" },
  { id: "H", name: "face hook (dark)", src: media("3948b4a0844433b1"), title: "Long-distance gf reel, face hook", meta: "4.53 s, caption kept, 1080×1920", sec: 4.53, shape: "b" },
  { id: "I", name: "face hook (pp)", src: media("87bb657781b356a6"), title: "Face hook, caption kept", meta: "2.97 s shown (fed as 4.00 s), caption kept, 720×1280", sec: 4, shape: "b" },
  { id: "J", name: "long hook", src: media("113bd38754679171"), title: "Long hook, caption kept", meta: "7.20 s, caption kept, 720×1280", sec: 7.2, shape: "b" },
  { id: "K", name: "letterloop hook", src: media("b3123ef0c22cb0b9"), title: "Letterloop desk selfie, hook", meta: "7.97 s, caption kept, 1080×1920 (shown 720×1280)", sec: 7.97, shape: "b" },
  { id: "L", name: "stressed study hook", src: media("62b3f663456a452c"), title: "Stressed nursing student desk selfie, hook", meta: "5.03 s, caption kept, 1080×1920 (shown 720×1280)", sec: 5.03, shape: "b" },
  { id: "M", name: "close-up smile (image)", kind: "image", src: media("926f7087e6b27073"), title: "Close-up selfie, small smile", meta: "still image, 732×732, no text", sec: 4, shape: "a" },
];

const BASE_PROMPT =
  "Replace the person in the video with the person from the reference image: change only her face, hair and skin. Keep everything else exactly as filmed: camera, framing, distance, motion, timing, hands, clothing, jewelry, background and lighting.";
const TEXT_LINES = { remove: "REMOVE all text on screen.", keep: "Keep all text in the frame as is." };
const RES = { genjutsu_lite: ["720p", "1080p", "4k"], recast: ["480p", "720p", "1080p"], kling_mc: ["720p", "1080p"] };
// credits per clip for a 4.00 s source, from Higgsfield quotes (2026-12); null = not quoted yet
const PRICE = { genjutsu_lite: { "720p": 8, "1080p": 20, "4k": null }, recast: { "480p": 16, "720p": 28, "1080p": 100 }, kling_mc: { "720p": 9, "1080p": null } };
const ENG_NOTE = {
  genjutsu_lite: "Swaps the person in the clip. Cheapest.",
  recast: "Swaps the person in the clip. Cleanest on clip B.",
  kling_mc: "Animates the character photo with the clip's movement: outfit and look come from the photo. Framing can come out wider. No prompt.",
};
const ENG_LABEL = { wan3_0: "Wan 3.0", genjutsu_lite: "Genjutsu Lite", recast: "Recast (full)", kling_mc: "Kling 3.0 motion", gpt_image_2_6: "Image edit" };
const ENG_SHORT = { wan3_0: "Wan 3.0", genjutsu_lite: "Lite", recast: "Recast", kling_mc: "Kling", gpt_image_2_6: "Image edit" };
const LABEL = { queued: "Queued, waiting for the worker", running: "Recasting", done: "Done", failed: "Failed" };
// legacy extra takes on early rows
const EXTRA_TAKES = [
  ["outBNoText", "B · no text", "B-notext"],
  ["outBCaption", "B · new caption", "B-caption"],
  ["outBCaptionHF", "B · new caption (Lite)", "B-caption-lite"],
  ["outBRecast", "B · Recast (full)", "B-recast"],
  ["outBKling", "B · Kling 3.0 motion (white tee, sky, no text)", "B-kling-mc"],
  ["outBRecastSky", "B · Recast full (white tee, sky, no text)", "B-recast-sky"],
  ["outBLiteSky", "B · Recast Lite (white tee, sky, no text)", "B-lite-sky"],
];

const safeUrl = (u) => (typeof u === "string" && (u.startsWith("/api/recast/media/") || u.startsWith("https://")) ? u : "");
const fmt = (iso) => {
  try {
    return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};
const clipCost = (p, id) => {
  const c = CLIPS.find((x) => x.id === id);
  return p == null || !c ? null : Math.ceil((p * c.sec) / 4);
};
const MIN_LEN = 4, MAX_LEN = 30; // 4 s = native (no length sent); the worker stretches the feed for more
const lenTxt = (n) => (Number.isInteger(n) ? n : n.toFixed(1)) + " s";
const withTextLine = (prompt, which) => {
  let v = (prompt || "").trimEnd();
  for (const l of Object.values(TEXT_LINES)) if (v.endsWith(l)) v = v.slice(0, -l.length).trimEnd();
  return (v ? v + "\n" : "") + TEXT_LINES[which];
};
const DEFAULT_PROMPT = withTextLine(BASE_PROMPT, "remove");
const MAX_UPLOAD = 4 * 1024 * 1024;

const stTxt = (j) => (j.status === "queued" ? "queued" : (ENG_SHORT[j.engine] || j.engine || "Recast") + " · " + j.status);

function charList(jobs) {
  const g = new Map();
  for (const j of jobs) {
    const k = j.characterAssetId || j.id;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(j);
  }
  return [...g.values()]
    .map((rs) => ({
      rs: rs.slice().sort((a, b) => (a.status === "character") - (b.status === "character")),
      key: rs[0].characterAssetId || "",
      no: Math.min(...rs.map((r) => +r.charNo || 1e9)),
      first: rs.map((r) => r.createdAt || "").sort()[0],
      desc: (rs.find((r) => r.charDesc) || {}).charDesc || "",
      url: safeUrl(rs[0].characterUrl),
    }))
    .sort((a, b) => a.no - b.no || (a.first < b.first ? -1 : 1));
}

async function api(path, opts) {
  const res = await fetch(API + path, { credentials: "same-origin", ...opts });
  if (res.status === 401) {
    window.location.href = "/?next=/recast";
    throw new Error("Signed out");
  }
  if (!res.ok) {
    let msg = "error " + res.status;
    try {
      msg = (await res.json()).error || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

// Phone photos can pass the 4.5 MB request limit: re-encode as JPEG at <= 2048 px when needed.
async function shrinkImage(f) {
  if (f.size <= MAX_UPLOAD) return f;
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
  return new File([blob], (f.name || "character").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

// Mirror: flip a take left-right in the browser. Images via canvas; videos re-recorded frame by frame (real time).
async function mirrorBlob(url, kind) {
  if (kind === "image") {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.translate(c.width, 0);
    g.scale(-1, 1);
    g.drawImage(img, 0, 0);
    return { blob: await new Promise((r) => c.toBlob(r, "image/png")), ext: "png" };
  }
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  await new Promise((ok, bad) => {
    v.onloadeddata = ok;
    v.onerror = () => bad(new Error("video failed to load"));
  });
  const c = document.createElement("canvas");
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  const g = c.getContext("2d");
  const draw = () => {
    g.setTransform(-1, 0, 0, 1, c.width, 0);
    g.drawImage(v, 0, 0, c.width, c.height);
  };
  draw();
  const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error("this browser cannot record video");
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8e6 });
  const parts = [];
  rec.ondataavailable = (ev) => ev.data && ev.data.size && parts.push(ev.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  rec.start(100);
  let live = true;
  const loop = () => {
    if (!live) return;
    draw();
    v.requestVideoFrameCallback ? v.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
  };
  v.currentTime = 0;
  await v.play();
  loop();
  await new Promise((r) => (v.onended = r));
  live = false;
  draw();
  rec.stop();
  await stopped;
  const type = mime.split(";")[0];
  return { blob: new Blob(parts, { type }), ext: type === "video/mp4" ? "mp4" : "webm" };
}

async function saveFile({ url, name, kind, flipped, setLabel }) {
  let blob = null;
  let fname = name;
  if (flipped) {
    setLabel("Mirroring…");
    const r = await mirrorBlob(url, kind);
    blob = r.blob;
    fname = name.replace(/\.(mp4|png|webm)$/, "") + "-mirrored." + r.ext;
  } else {
    setLabel("…");
    blob = await (await fetch(url, { credentials: "same-origin" })).blob();
  }
  if (navigator.canShare) {
    try {
      const f = new File([blob], fname, { type: blob.type || "video/mp4" });
      if (navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f] });
        return;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function ClipDownload({ c }) {
  const [label, setLabel] = useState(null);
  const isImg = c.kind === "image";
  const go = async () => {
    try {
      await saveFile({ url: c.src, name: `recast-clip-${c.id}${isImg ? ".png" : ".mp4"}`, kind: isImg ? "image" : "video", flipped: false, setLabel });
    } catch {
      setLabel("Failed");
      setTimeout(() => setLabel(null), 2500);
      return;
    }
    setLabel(null);
  };
  return (
    <button className="btn sm dl" disabled={!!label && label !== "Failed"} onClick={go}>
      {label || "Download"}
    </button>
  );
}

const SPEEDS = [0.5, 1, 2];

function Take({ j, k, name, cls, reelReq, onReel }) {
  const o = j[k] || {};
  const url = safeUrl(o.url);
  const isImg = o.type === "image";
  const [flip, setFlip] = useState(false);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(null);
  const [speed, setSpeed] = useState(1);
  const vid = useRef(null);
  useEffect(() => {
    if (vid.current) vid.current.playbackRate = speed;
  }, [speed]);
  const letter = k.replace(/^out/, "");
  const fname = `recast-${j.id}-${EXTRA_TAKES.find((x) => x[0] === k)?.[2] ?? letter}${isImg ? ".png" : ".mp4"}`;
  const r = reelReq && reelReq.jobId === j.id && (reelReq.takeKey || "outA") === k ? reelReq : null;
  const st = !r
    ? ""
    : r.status === "applied"
    ? "Applied " + fmt(r.appliedAt)
    : r.status === "failed"
    ? "Failed: " + (r.reason || "no reason given")
    : r.status === "requested"
    ? "Requested " + fmt(r.requestedAt) + ". Waiting for the worker."
    : r.status;
  const download = async () => {
    try {
      await saveFile({ url, name: fname, kind: isImg ? "image" : "video", flipped: flip, setLabel });
    } catch {
      setLabel("Failed");
      setTimeout(() => setLabel(null), 2500);
      return;
    }
    setLabel(null);
  };
  const body = url ? (
    isImg ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={"med img" + (flip ? " flip" : "")} src={url} alt={name} />
    ) : (
      <video
        ref={vid}
        className={"med" + (flip ? " flip" : "")}
        src={url}
        controls
        loop
        playsInline
        muted
        preload="metadata"
        onLoadedMetadata={(e) => (e.currentTarget.playbackRate = speed)}
      />
    )
  ) : (
    <div className="ph med">{j.status === "failed" ? "No output" : j.status === "done" ? "Not run in this test" : j.status === "running" ? "Recasting…" : "Waits for the worker"}</div>
  );
  return (
    <div className={`take ${cls}${open ? " open" : ""}`}>
      <div className="lab">
        <span className="tn">{name}</span>
        {url && (
          <span className="acts">
            <button className="btn sm dl" disabled={!!label && label !== "Failed"} onClick={download}>
              {label || (flip ? "Download mirrored" : "Download")}
            </button>
            <button type="button" className="btn sm more" aria-expanded={open} aria-label="More actions: Mirror, reel demo" onClick={() => setOpen(!open)}>
              ⋯
            </button>
          </span>
        )}
      </div>
      {body}
      {url && (
        <div className="reel">
          <button className={"btn sm" + (flip ? " on" : "")} aria-pressed={flip} onClick={() => setFlip(!flip)}>
            {flip ? "Mirrored" : "Mirror"}
          </button>
          {!isImg && (
            <button
              type="button"
              className={"btn sm spd" + (speed !== 1 ? " on" : "")}
              aria-label={`Playback speed ${speed}×, tap for ${SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]}×`}
              onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
            >
              {speed}×
            </button>
          )}
          <button className="btn sm" onClick={() => onReel(j.id, k, url)}>
            {r && r.status === "requested" ? "Requested" : "Use in reel demo"}
          </button>
          {st && <span className={"rst " + (r ? r.status : "")}>{st}</span>}
        </div>
      )}
    </div>
  );
}

export default function Studio() {
  const [jobs, setJobs] = useState(null);
  const [loadErr, setLoadErr] = useState("");
  const [reelReq, setReelReq] = useState(null);
  const [tab, setTab] = useState("studio");
  const [view, setView] = useState("comfortable");
  const [viewSet, setViewSet] = useState(false);
  const [charSel, setCharSel] = useState("new");
  const [picked, setPicked] = useState(null);
  const [prevUrl, setPrevUrl] = useState("");
  const [over, setOver] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const [engine, setEngine] = useState("genjutsu_lite");
  const [res, setRes] = useState("720p");
  const [scene, setScene] = useState("image");
  const [text, setText] = useState("remove");
  const [len, setLen] = useState(MIN_LEN);
  const [smooth, setSmooth] = useState(true);
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [msg, setMsg] = useState({ t: "", err: false, go: false });
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState("");
  const pendingRun = useRef(null);

  const jobsL = useMemo(() => jobs || [], [jobs]);
  const chars = useMemo(() => charList(jobsL), [jobsL]);
  // status "character" rows are photo-only characters: listed and selectable, never runs
  const runs = useMemo(() => (jobs ? jobs.filter((j) => j.status !== "character") : null), [jobs]);
  const withKey = chars.filter((c) => c.key);

  // remembered per viewer
  useEffect(() => {
    try {
      const v = localStorage.getItem("recast.view");
      if (v === "compact" || v === "comfortable") {
        setView(v);
        setViewSet(true);
      } else if (window.matchMedia("(max-width:600px)").matches) setView("compact");
      const t = localStorage.getItem("recast.tab");
      if (/^#run-/.test(location.hash)) {
        pendingRun.current = location.hash.slice(1);
        setTab("gen");
      } else if (t === "studio" || t === "gen") setTab(t);
    } catch {}
  }, []);
  const pickView = (v) => {
    setView(v);
    setViewSet(true);
    try {
      localStorage.setItem("recast.view", v);
    } catch {}
  };
  const showTab = (t) => {
    setTab(t);
    try {
      localStorage.setItem("recast.tab", t);
    } catch {}
  };

  const load = useCallback(async () => {
    try {
      const d = await api("/jobs");
      setJobs(d.jobs || []);
      setReelReq(d.reelRequest || null);
      setLoadErr("");
    } catch (e) {
      setLoadErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => !document.hidden && load(), 5000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (pendingRun.current && jobs && tab === "gen") {
      const el = document.getElementById(pendingRun.current);
      pendingRun.current = null;
      if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
  }, [jobs, tab]);
  const goRun = (id) => {
    pendingRun.current = id;
    showTab("gen");
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 50);
  };

  useEffect(() => {
    if (charSel !== "new" && !withKey.some((c) => c.key === charSel)) setCharSel("new");
  }, [charSel, withKey]);

  const eng = engine;
  const opts = RES[eng];
  const resSel = opts.includes(res) ? res : "720p";
  const p = PRICE[eng][resSel];
  const lenOn = len > MIN_LEN;
  // cost scales with seconds; images ignore the length
  const costOf = (id) => {
    const c = CLIPS.find((x) => x.id === id);
    return lenOn && c && c.kind !== "image" && p != null ? Math.ceil((p * len) / 4) : clipCost(p, id);
  };
  const total = [...checked].reduce((t, id) => t + (costOf(id) || 0), 0);
  const isNew = charSel === "new";
  const cur = isNew ? null : withKey.find((x) => x.key === charSel);
  const ready = (isNew ? !!picked : !!cur) && checked.size > 0 && !busy;

  const pick = async (f) => {
    if (!f || !f.type.startsWith("image/")) return setMsg({ t: "Pick an image file.", err: true });
    if (f.size > 40 * 1024 * 1024) return setMsg({ t: "Image is over 40 MB.", err: true });
    setPicked(f);
    setPrevUrl(URL.createObjectURL(f));
    setMsg({ t: "" });
    setCharSel("new");
  };
  useEffect(() => {
    const onPaste = (e) => {
      const a = document.activeElement;
      if (a && (a.isContentEditable || (a.tagName === "INPUT" && a.type !== "file") || a.tagName === "TEXTAREA")) return;
      const cd = e.clipboardData;
      if (!cd) return;
      let f = null;
      for (const it of cd.items || []) if (it.kind === "file" && it.type.startsWith("image/")) { f = it.getAsFile(); if (f) break; }
      e.preventDefault();
      if (!f) return setMsg({ t: "Clipboard has no image. Copy an image, then paste.", err: true });
      pick(f);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const queue = async () => {
    if (!ready) return;
    setBusy(true);
    setMsg({ t: isNew ? "Uploading…" : "Queuing…" });
    try {
      const fd = new FormData();
      if (isNew) fd.append("photo", await shrinkImage(picked));
      else fd.append("reuseCharacterOf", cur.rs.slice().sort((a, b) => (b.hfCharacterHeadMediaId ? 1 : 0) - (a.hfCharacterHeadMediaId ? 1 : 0))[0].id);
      const list = CLIPS.map((c) => c.id).filter((id) => checked.has(id));
      list.forEach((c) => fd.append("clips[]", c));
      fd.append("engine", eng);
      fd.append("resolution", resSel);
      if (lenOn) fd.append("length", String(len));
      if (lenOn && !smooth) fd.append("stretchMode", "frames");
      if (eng === "kling_mc") fd.append("scene", scene);
      else {
        fd.append("prompt", (prompt || "").trim() || DEFAULT_PROMPT);
        fd.append("text", text);
      }
      await api("/jobs", { method: "POST", body: fd });
      setMsg({ t: "Queued " + list.join(" + ") + ". It is in the Generations tab; the worker starts it on its own.", go: true });
      setChecked(new Set());
      if (isNew) {
        setPicked(null);
        setPrevUrl("");
      }
      load();
    } catch (e) {
      setMsg({ t: "Could not queue: " + e.message, err: true });
    }
    setBusy(false);
  };

  const requestReel = async (jobId, takeKey, clipUrl) => {
    try {
      await api("/reel-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, takeKey, clipUrl }) });
      load();
    } catch {}
  };
  const remove = async (id) => {
    if (armed !== id) return setArmed(id);
    try {
      await api("/jobs/" + id, { method: "DELETE" });
      setArmed("");
      load();
    } catch {
      setArmed("");
    }
  };

  const jobCard = (j) => {
    const thumb = safeUrl(j.characterUrl);
    const nExtra = EXTRA_TAKES.filter(([k]) => j[k]).length + 1;
    const rcls = nExtra >= 3 ? " run4" : nExtra === 2 ? " run3" : "";
    const rm = j.status === "queued" || j.status === "failed";
    return (
      <article key={j.id} className={"panel run" + rcls} id={"run-" + j.id}>
        <div className="who">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumb ? <img src={thumb} alt="Character" /> : <img alt="" />}
          <div>
            {j.charNo ? <><span className="chip">#{j.charNo}</span>{" "}</> : null}
            <span className={"pill " + j.status}>{LABEL[j.status] || j.status}</span>
            <div className="meta">
              <span className="eng">
                {ENG_LABEL[j.engine] || j.engine || "Recast"}
                {j.resolution ? " " + j.resolution : ""}
                {j.length ? " · " + lenTxt(Number(j.length)) + (j.stretchMode === "frames" ? " no smoothing" : "") : ""}
                {j.scene ? " · background from " + (j.scene === "video" ? "clip" : "photo") : ""}
              </span>{" "}
              · {fmt(j.createdAt)}
              {j.cost ? " · " + j.cost + " credits" : ""}
            </div>
            {rm && (
              <button className="btn sm rmb" onClick={() => remove(j.id)}>
                {armed === j.id ? "Tap again to remove" : "Remove"}
              </button>
            )}
          </div>
        </div>
        <div className="takes">
          {CLIPS.map((c) =>
            (j.clips ? j.clips.includes(c.id) : c.id === "A" || c.id === "B") || j["out" + c.id] ? (
              <Take key={c.id} j={j} k={"out" + c.id} name={`Clip ${c.id} · ${c.name}`} cls={c.shape} reelReq={reelReq} onReel={requestReel} />
            ) : null
          )}
          {EXTRA_TAKES.map(([k, name]) => (j[k] ? <Take key={k} j={j} k={k} name={name} cls="b" reelReq={reelReq} onReel={requestReel} /> : null))}
        </div>
        {j.reason && <p className="reason">{j.reason}</p>}
        {j.prompt && (
          <details className="pr">
            <summary>Prompt</summary>
            <p>{j.prompt}</p>
          </details>
        )}
      </article>
    );
  };

  return (
    <main className="rs" data-view={view}>
      <div className="band">
        <h1>Recast Studio</h1>
        <p className="lede">Pick a character and the clips you want. Higgsfield Recast swaps the person in each clip; scene, camera and hands stay as filmed.</p>
      </div>

      {loadErr && /offline/i.test(loadErr) && (
        <div className="band" style={{ paddingTop: 0, paddingBottom: 12 }}>
          <div className="empty" role="status">{loadErr}</div>
        </div>
      )}
      <div className="band" style={{ paddingTop: 0, paddingBottom: 16 }}>
        <div className="bar">
          <div className="tabs" role="tablist" aria-label="Sections">
            <button type="button" className="tab" role="tab" aria-selected={tab === "studio"} onClick={() => showTab("studio")}>
              Recast Studio
            </button>
            <button type="button" className="tab" role="tab" aria-selected={tab === "gen"} onClick={() => showTab("gen")}>
              Generations<span className="n">{runs ? " · " + runs.length : ""}</span>
            </button>
          </div>
          <div className="vw">
            <span id="vwl">View</span>
            <div className="seg" role="radiogroup" aria-labelledby="vwl">
              {["comfortable", "compact"].map((v) => (
                <label className="sg" key={v}>
                  <input type="radio" name="view" checked={view === v} onChange={() => pickView(v)} />
                  <span>{v === "compact" ? "Compact" : "Comfortable"}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>

      {tab === "studio" && (
        <div role="tabpanel">
          <div className="band" style={{ paddingTop: 0, paddingBottom: 20 }}>
            <nav className="panel" aria-labelledby="idxh">
              <h2 id="idxh">Characters</h2>
              <ol className="idxl">
                {!chars.length && <li className="meta">{jobs ? "No characters yet." : "Loading…"}</li>}
                {chars.map((c) => (
                  <li key={c.rs[0].id}>
                    <a className="ic" href={"#run-" + c.rs[0].id} onClick={(e) => { e.preventDefault(); goRun("run-" + c.rs[0].id); }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.url ? <img src={c.url} alt={"Character " + (c.no < 1e9 ? c.no : "")} /> : <img alt="" />}
                      <span className="chip">#{c.no < 1e9 ? c.no : "?"}</span>
                    </a>
                    <div className="it">
                      <div>{c.desc || "Not described yet"}</div>
                      <div>
                        {c.rs.filter((r) => r.status !== "character").map((r, i) => (
                          <span key={r.id}>
                            {i ? ", " : ""}
                            <a href={"#run-" + r.id} onClick={(e) => { e.preventDefault(); goRun("run-" + r.id); }}>{stTxt(r)}</a>
                          </span>
                        ))}
                        {c.rs.every((r) => r.status === "character") && "No runs yet"}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </nav>
          </div>

          <div className="band top" style={{ paddingTop: 0 }}>
            <section className="panel" aria-labelledby="newh">
              <h2 id="newh">New run</h2>
              <fieldset className="fs">
                <legend>Character</legend>
                <div className="chars" role="radiogroup" aria-label="Character">
                  <label className="opt" title="New photo">
                    <input type="radio" name="char" checked={isNew} onChange={() => { setCharSel("new"); setMsg({ t: "" }); }} aria-label="New photo" />
                    <span className="face">New<br />photo</span>
                  </label>
                  {withKey.map((c) => (
                    <label className="opt" key={c.key} title={c.desc}>
                      <input type="radio" name="char" checked={charSel === c.key} onChange={() => { setCharSel(c.key); setMsg({ t: "" }); }} aria-label={`Character ${c.no < 1e9 ? c.no : ""} ${c.desc}`} />
                      <span className="face">{/* eslint-disable-next-line @next/next/no-img-element */}{c.url ? <img src={c.url} alt="" /> : "?"}</span>
                      <span className="chip">#{c.no < 1e9 ? c.no : "?"}</span>
                    </label>
                  ))}
                </div>
                <p className="picked-desc">{cur ? "#" + (cur.no < 1e9 ? cur.no : "?") + (cur.desc ? " · " + cur.desc : "") : ""}</p>
              </fieldset>
              {isNew && (
                <label className={"drop" + (over ? " over" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
                  <input type="file" accept="image/*" onChange={(e) => pick(e.target.files[0])} />
                  {!picked && (
                    <span>
                      Tap to choose a character photo.<br />
                      <small>Paste (⌘V) or drop an image. One person, face clear.</small>
                    </span>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {picked && <img src={prevUrl} alt="Chosen character" />}
                </label>
              )}
              <fieldset className="fs" style={{ marginTop: 14 }}>
                <legend>Clips to recast</legend>
                <div className="cks">
                  {CLIPS.map((c) => {
                    const v = costOf(c.id);
                    return (
                      <label className="ck" key={c.id}>
                        <input type="checkbox" checked={checked.has(c.id)} onChange={(e) => { const n = new Set(checked); e.target.checked ? n.add(c.id) : n.delete(c.id); setChecked(n); setMsg(n.size ? { t: "" } : { t: "Pick at least one clip.", err: true }); }} />
                        Clip {c.id} · {c.name}
                        <span>{v == null ? "price not quoted" : v + " credits"}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <fieldset className="fs" style={{ marginTop: 14 }}>
                <legend>Model</legend>
                <div className="seg" role="radiogroup" aria-label="Model">
                  {[["genjutsu_lite", "Genjutsu Lite"], ["recast", "Recast (full)"], ["kling_mc", "Kling 3.0 motion"]].map(([v, l]) => (
                    <label className="sg" key={v}>
                      <input type="radio" name="engine" checked={engine === v} onChange={() => { setEngine(v); if (!RES[v].includes(res)) setRes("720p"); }} />
                      <span>{l}</span>
                    </label>
                  ))}
                </div>
                <p className="picked-desc">{ENG_NOTE[eng]}</p>
              </fieldset>
              {eng === "kling_mc" && (
                <fieldset className="fs">
                  <legend>Background</legend>
                  <div className="seg" role="radiogroup" aria-label="Background">
                    {[["image", "From character photo"], ["video", "From the clip"]].map(([v, l]) => (
                      <label className="sg" key={v}>
                        <input type="radio" name="scene" checked={scene === v} onChange={() => setScene(v)} />
                        <span>{l}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <fieldset className="fs">
                <legend>Resolution</legend>
                <div className="seg" role="radiogroup" aria-label="Resolution">
                  {opts.map((r) => (
                    <label className="sg" key={r}>
                      <input type="radio" name="res" checked={resSel === r} onChange={() => setRes(r)} />
                      <span>{r}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="fs">
                <legend>Length</legend>
                <div className="lenrow">
                  <input type="range" className="lenrng" min={MIN_LEN} max={MAX_LEN} step={0.5} value={len} aria-label="Output length in seconds" onChange={(e) => setLen(Number(e.target.value))} />
                  <output className="lenout">{lenOn ? lenTxt(len) : "Native"}</output>
                </div>
                {lenOn && (
                  <div className="seg" role="radiogroup" aria-label="Slow-down style">
                    {[[true, "Smooth"], [false, "No smoothing"]].map(([v, l]) => (
                      <label className="sg" key={l}>
                        <input type="radio" name="smooth" checked={smooth === v} onChange={() => setSmooth(v)} />
                        <span>{l}</span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="picked-desc">
                  {lenOn
                    ? "Each video clip ticked is slowed to " + lenTxt(len) + (smooth ? " (smooth: new in-between frames are made)" : " (no smoothing: each frame is held longer, a lower frame rate)") + " before it is sent, so the take comes out that long. Images ignore it. Cost grows with the seconds; the worker quotes it first."
                    : "Native: each clip keeps its own length. Drag right (up to 30 s) to stretch every ticked video clip."}
                </p>
              </fieldset>
              {eng !== "kling_mc" && (
                <>
                  <fieldset className="fs">
                    <legend>Text on screen</legend>
                    <div className="seg" role="radiogroup" aria-label="Text on screen">
                      {[["remove", "No text"], ["keep", "Keep text"]].map(([v, l]) => (
                        <label className="sg" key={v}>
                          <input type="radio" name="text" checked={text === v} onChange={() => { setText(v); setPrompt(withTextLine(prompt, v)); }} />
                          <span>{l}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="fs" style={{ display: "block" }}>
                    <span className="lgd">Prompt</span>
                    <textarea rows={5} className="ta" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
                    <button type="button" className="btn sm" style={{ marginTop: 6 }} onClick={() => setPrompt(withTextLine(BASE_PROMPT, text))}>
                      Reset to default
                    </button>
                  </label>
                </>
              )}
              <p className="est">
                {!checked.size ? "Pick at least one clip. About 0 credits." : p == null ? "Price not quoted yet for " + resSel + ". The worker quotes it before running." : "About " + total + " credits for " + checked.size + " clip" + (checked.size > 1 ? "s" : "") + "."}
              </p>
              <button className="btn go" disabled={!ready} onClick={queue}>
                Queue run
              </button>
              <p className={"msg" + (msg.err ? " err" : "")} role="status">
                {msg.t}
                {msg.go && (
                  <button type="button" className="btn sm" onClick={() => showTab("gen")}>
                    Open Generations
                  </button>
                )}
              </p>
              <p className="note">Queued runs are picked up by the worker on the Mac, usually within a minute. Credits per clip at 720p are shown next to each clip.</p>
            </section>
            <section className="panel" aria-labelledby="clipsh">
              <h2 id="clipsh">Fixed clips &amp; images</h2>
              <div className="clips">
                {CLIPS.map((c) => (
                  <figure className="clip" key={c.id}>
                    {c.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.src} alt={c.title} style={{ width: "100%", display: "block", borderRadius: 10 }} />
                    ) : (
                      <video src={c.src} muted loop playsInline autoPlay controls preload="metadata" />
                    )}
                    <figcaption>
                      Clip {c.id} · {c.title}
                      <span>{c.meta}</span>
                    </figcaption>
                    <ClipDownload c={c} />
                  </figure>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {tab === "gen" && (
        <div role="tabpanel">
          <div className="band" style={{ paddingTop: 0 }}>
            <h2>Runs</h2>
            <div className="runs">
              {loadErr && !jobs && !/offline/i.test(loadErr) && <div className="empty">Could not load runs ({loadErr}).</div>}
              {!jobs && !loadErr && <div className="empty">Loading runs…</div>}
              {runs && !runs.length && <div className="empty">No runs yet. Queue the first one in the Recast Studio tab.</div>}
              {runs && runs.map(jobCard)}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

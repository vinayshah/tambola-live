"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronRight, CircleHelp, Copy, Crown, Expand, Gamepad2, Hash, ListOrdered, LoaderCircle, Pause, Play, Plus, QrCode, Radio, RotateCcw, Settings2, ShieldCheck, Sparkles, Ticket, Trash2, Trophy, Users, Volume2, VolumeX, Wifi, X } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import QRCode from "qrcode";
import type { Prize, PublicGame, Settings } from "@/lib/game";
import { prizeAmounts } from "@/lib/prizes";
import { useDrawFeedback } from "./use-draw-feedback";

const demoSettings: Settings = { name: "Tambola night", maxNumber: 99, mode: "manual", interval: 5, ticketPrice: 0, currency: "INR" };
const defaultPrizes = ["Early five", "Four corners", "Top line", "Middle line", "Bottom line", "Full house"];
type Tab = "board" | "players" | "prizes";
type Modal = "settings" | "share" | "reset" | "help" | null;
const money = (amount: number, currency = "INR") => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);
const subscribeBrowser = () => () => {};

export default function Tambola({ roomId }: { roomId?: string }) {
  const router = useRouter();
  const [game, setGame] = useState<PublicGame | null>(null);
  const token = useSyncExternalStore(subscribeBrowser, () => roomId ? localStorage.getItem(`tambola-manager:${roomId}`) : null, () => null);
  const origin = useSyncExternalStore(subscribeBrowser, () => process.env.NEXT_PUBLIC_APP_URL || window.location.origin, () => "");
  const [tab, setTab] = useState<Tab>("board");
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [connected, setConnected] = useState(true);
  const { notice, soundEnabled, toggleSound, notify, dismissNotice } = useDrawFeedback();
  const [now, setNow] = useState(0);
  const [joinCode, setJoinCode] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [tickets, setTickets] = useState(1);
  const [prizeName, setPrizeName] = useState("");
  const [prizeWeight, setPrizeWeight] = useState(10);
  const [draft, setDraft] = useState<Settings>(demoSettings);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [award, setAward] = useState<Prize | null>(null);
  const [winnerIds, setWinnerIds] = useState<string[]>([]);
  const [verified, setVerified] = useState(false);
  const latest = useRef<PublicGame | null>(null);
  const manager = !roomId || !!token;
  const settings = game?.settings ?? demoSettings;
  const draws = game?.draws ?? [];
  const current = draws.at(-1);
  const status = game?.status ?? "setup";
  const totalTickets = game?.players.reduce((n, p) => n + p.tickets, 0) ?? 0;
  const amounts = game ? prizeAmounts(game) : [];
  const pool = totalTickets * settings.ticketPrice;
  const gameId = game?.id;
  const joinUrl = gameId && origin ? `${origin.replace(/\/$/, "")}/game/${gameId}` : "";
  const accept = useCallback((state: PublicGame) => {
    if (!latest.current || state.round > latest.current.round || state.version >= latest.current.version) {
      notify(state);
      latest.current = state;
      setGame(state);
    }
  }, [notify]);

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        const response = await fetch(`/api/games/${roomId}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (active) { accept(data); setConnected(true); setConnectionError(""); }
      } catch (e) {
        if (active) { setConnected(false); setConnectionError(e instanceof Error ? e.message : "Connection lost. Reconnecting..."); }
      }
      if (active) timer = setTimeout(poll, 1200);
    }
    poll();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [roomId, accept]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (modal !== "share" || !joinUrl) return;
    let active = true;
    QRCode.toDataURL(joinUrl, { width: 280, margin: 2, color: { dark: "#123d32", light: "#ffffff" } }).then(data => { if (active) setQr(data); }).catch(() => { if (active) setError("Could not generate QR code. Use the join link instead."); });
    return () => { active = false; };
  }, [modal, joinUrl]);

  useEffect(() => {
    if (!modal && !award) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setModal(null); setAward(null); } };
    document.addEventListener("keydown", escape);
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>("[role=dialog]");
    dialog?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !dialog) return;
      const nodes = [...dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [href]")];
      if (!nodes.length) return;
      if (event.shiftKey && (document.activeElement === nodes[0] || document.activeElement === dialog)) { event.preventDefault(); nodes.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault(); nodes[0].focus(); }
    };
    document.addEventListener("keydown", trap);
    return () => { document.removeEventListener("keydown", escape); document.removeEventListener("keydown", trap); previous?.focus(); };
  }, [modal, award]);

  async function create() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/games", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      localStorage.setItem(`tambola-manager:${data.game.id}`, data.managerToken);
      router.push(`/game/${data.game.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create game."); setBusy(false); }
  }

  async function action(payload: Record<string, unknown>): Promise<boolean> {
    if (!game || !token || busy) return false;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/games/${game.id}`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-manager-token": token },
        body: JSON.stringify({ ...payload, version: latest.current?.version }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      accept(data);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); return false; }
    finally { setBusy(false); }
  }

  function openSettings() { setDraft({ ...settings }); setModal("settings"); }
  async function copy() {
    try { await navigator.clipboard.writeText(joinUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setError("Copy is unavailable here. Select and copy the join link below."); }
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setError("Full screen is not available in this browser."); }
  }
  const close = () => { setModal(null); setAward(null); };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#game-content">Skip to game</a>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Tambola Live home"><span className="brand-icon"><Gamepad2 size={26} /></span><span>tambola<span className="brand-live">live<span className="tiny-dot" /></span></span></Link>
        <div className="header-right"><span className="desktop-note">Good times. One number at a time.</span><button data-sound-toggle className={`sound-toggle ${soundEnabled ? "enabled" : ""}`} onClick={toggleSound} aria-label={soundEnabled ? "Mute draw sounds" : "Enable draw sounds"} aria-pressed={soundEnabled}>{soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}<span>{soundEnabled ? "Sound on" : "Enable sound"}</span></button><button className="icon-button" onClick={() => setModal("help")} aria-label="How to play"><CircleHelp size={20} /></button><div className="avatar">{manager ? "M" : "P"}</div></div>
      </header>

      {notice && <div className="draw-notice" key={`${notice.round}-${notice.count}`} role="status" aria-live="polite" aria-atomic="true"><span className="notice-spark"><Sparkles size={23} /></span><div className="notice-copy"><span>NEW NUMBER CALLED</span><strong>Eyes on your ticket!</strong></div><span className="notice-number">{String(notice.number).padStart(2, "0")}</span><button className="icon-button" onClick={dismissNotice} aria-label="Dismiss number pop-up"><X size={17} /></button><div className="notice-timer" /></div>}

      <section className={`hero ${game ? "in-game" : ""}`}>
        <div className="page-heading">
          <div className="hero-copy"><div className="eyebrow"><span /> REAL PEOPLE. REAL TICKETS. GOOD TIMES.</div><h1>{game ? settings.name : <>A little luck.<br /><span>A lot of together.</span></>}</h1><p>{manager ? "Your people. Your pace. One unforgettable game night." : "Keep your ticket handy. Every number appears here, live."}</p><div className="hero-features"><span><ShieldCheck size={16} aria-hidden="true" />No repeat numbers</span><span><Radio size={16} aria-hidden="true" />Live for everyone</span><span><Ticket size={16} aria-hidden="true" />Physical-ticket friendly</span></div></div>
          <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="hero-ball ball-seven">07</span><span className="hero-ball ball-forty-two">42</span><span className="hero-ball ball-ninety-nine">99</span><Sparkles className="hero-spark" size={32} /><span className="hero-art-caption">THE NEXT ONE COULD BE YOURS.</span></div>
          <div className="heading-actions">{game && <span className="room-pill"><Hash size={14} /> {game.id}</span>}{manager && <button className="button secondary" onClick={() => game ? setModal("reset") : create()} disabled={busy}><Plus size={17} />{game ? "New round" : "Create a game"}</button>}</div>
        </div>
      </section>
      <main id="game-content" tabIndex={-1}>
        {(error || connectionError) && <div role="alert" className="error-banner">{error || connectionError}<button aria-label="Dismiss error" onClick={() => { setError(""); setConnectionError(""); }}><X size={16} /></button></div>}

        <div className="dashboard">
          <section className="main-column">
            <div className="game-card">
              <div className="card-toolbar">
                <div className="tabs" role="tablist" aria-label="Game views">
                  <button role="tab" aria-selected={tab === "board"} onClick={() => setTab("board")} className={tab === "board" ? "active" : ""}><Gamepad2 size={17} />Number board</button>
                  <button role="tab" aria-selected={tab === "players"} onClick={() => setTab("players")} className={tab === "players" ? "active" : ""}><Users size={17} />Players<span className="tab-count">{game?.players.length ?? 0}</span></button>
                  <button role="tab" aria-selected={tab === "prizes"} onClick={() => setTab("prizes")} className={tab === "prizes" ? "active" : ""}><Trophy size={17} />Prizes</button>
                </div>
                <button className="icon-button expand-button" onClick={fullscreen} aria-label="Toggle full screen"><Expand size={18} /></button>
              </div>

              {tab === "board" && <>
                <div className="caller-area">
                  <div className="caller-info"><span className={`status-pill ${status === "live" ? "is-live" : ""}`}><span />{status === "setup" ? "READY WHEN YOU ARE" : status === "live" ? "GAME IS LIVE" : status === "paused" ? "TAKING A BREATHER" : "ROUND COMPLETE"}</span><div className="last-called-label">THE LATEST CALL</div><div className="big-number" key={`${game?.round}-${draws.length}`} aria-live="polite" aria-label={current ? `Latest number ${current}` : "No numbers drawn"}>{current ? String(current).padStart(2, "0") : <span className="empty-number">?</span>}</div><div className="number-caption">{current ? `${draws.length} down. ${settings.maxNumber - draws.length} chances to go.` : "A little suspense is part of the fun."}</div></div>
                  <div className="caller-controls">
                    <div className="mode-label"><span><Radio size={16} />CALLING MODE</span>{manager && game && status === "setup" && <button onClick={openSettings}>Change <ChevronRight size={13} /></button>}</div>
                    <div className="mode-switch"><button className={settings.mode === "manual" ? "selected" : ""} disabled={!manager || !game || status !== "setup" || busy} onClick={() => action({ type: "settings", settings: { ...settings, mode: "manual" } })}><span className="switch-dot" />Manual</button><button className={settings.mode === "auto" ? "selected" : ""} disabled={!manager || !game || status !== "setup" || busy} onClick={() => action({ type: "settings", settings: { ...settings, mode: "auto" } })}><Sparkles size={14} />Automatic</button></div>
                    <p className="mode-description">{settings.mode === "auto" ? `A new number every ${settings.interval} seconds. Sit back and play.` : "Your game, your pace. Call a number when you're ready."}</p>
                    {manager ? <button className="button primary draw-button" disabled={busy || status === "finished"} onClick={() => !game ? create() : action({ type: status === "setup" || status === "paused" ? "start" : settings.mode === "auto" ? "pause" : "draw" })}>{busy ? <LoaderCircle className="spin" size={18} /> : status === "live" && settings.mode === "auto" ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}{!game ? "Let's play Tambola" : status === "setup" ? "Start the game" : status === "paused" ? "Resume game" : status === "finished" ? "Every number called!" : settings.mode === "auto" ? "Pause calling" : "Draw next number"}{status !== "finished" && <span className="button-shortcut"><ArrowRight size={15} /></span>}</button> : <div className="watching-label"><Radio size={17} />{status === "setup" ? "Waiting for your host" : status === "paused" ? "Your host has paused calling" : status === "finished" ? "That's a wrap!" : "You're watching live"}</div>}
                    <div className="under-controls">{manager && status === "live" && settings.mode === "manual" ? <button onClick={() => action({ type: "pause" })} disabled={busy}><Pause size={13} />Pause game</button> : <span><ShieldCheck size={13} />No repeats. Just fair play.</span>}<span title={soundEnabled ? "Draw chime enabled" : "Tap Enable sound at the top to hear draw chimes"}>{soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}</span></div>
                    {status === "live" && settings.mode === "auto" && game?.nextDrawAt && <div className="countdown">Next call in {Math.max(0, Math.ceil((game.nextDrawAt - now) / 1000))}s</div>}
                  </div>
                </div>

                <div className="board-section"><div className="section-title"><h2>The number board <span>01 — {settings.maxNumber}</span></h2><div className="board-legend"><span><i className="legend-drawn" />Called</span><span><i className="legend-latest" />Latest</span></div></div>
                  <div className="number-grid">{Array.from({ length: settings.maxNumber }, (_, i) => i + 1).map(n => <div key={n} aria-label={`${n}${n === current ? ", latest called" : draws.includes(n) ? ", called" : ", not called"}`} className={`number-cell ${draws.includes(n) ? "drawn" : ""} ${n === current ? "latest" : ""}`}>{String(n).padStart(2, "0")}{n === current && <span />}</div>)}</div>
                  <div className="board-bottom"><span><ShieldCheck size={14} />Every draw is random. Every number, only once.</span><span><strong>{draws.length}</strong> / {settings.maxNumber} called</span></div>
                  <div className="progress-track"><div style={{ width: `${draws.length / settings.maxNumber * 100}%` }} /></div>
                </div>
              </>}

              {tab === "players" && <div className="tab-content"><div className="section-title"><div><h2>The more, the merrier.</h2><p>Register everyone playing with a physical ticket.</p></div><Users size={27} /></div>
                {manager && game && <form className="inline-form" onSubmit={async e => { e.preventDefault(); if (await action({ type: "player-add", name: playerName, tickets })) { setPlayerName(""); setTickets(1); } }}><label className="grow">Player name<input required maxLength={60} value={playerName} onChange={e => setPlayerName(e.target.value)} placeholder="e.g. Priya" /></label><label>Tickets<input aria-label="Number of tickets" type="number" min={1} max={100} value={tickets} onChange={e => setTickets(Number(e.target.value))} required /></label><button className="button primary" disabled={busy}><Plus size={17} />Add player</button></form>}
                {!game?.players.length ? <div className="empty-state"><Users size={36} /><h3>A good game starts with good company.</h3><p>{manager ? "Create your game, then add your players here." : "Your host will add players here."}</p>{!game && <button className="button primary" onClick={create} disabled={busy}>Create a game<ArrowRight size={16} /></button>}</div> : <div className="player-list">{game.players.map((p, i) => <div key={p.id} className="player-row"><span className="player-avatar">{p.name[0].toUpperCase()}</span><div className="grow"><strong>{p.name}</strong><small>Player {String(i + 1).padStart(2, "0")}</small></div><span className="ticket-count"><Ticket size={15} />{p.tickets} {p.tickets === 1 ? "ticket" : "tickets"}</span><span>{money(p.tickets * settings.ticketPrice, settings.currency)}</span>{manager && <button className="icon-button" aria-label={`Remove ${p.name}`} onClick={() => action({ type: "player-remove", id: p.id })} disabled={busy}><Trash2 size={16} /></button>}</div>)}</div>}
              </div>}

              {tab === "prizes" && <div className="tab-content"><div className="section-title"><div><h2>A little something to play for.</h2><p>{status === "setup" ? "Customize positions and relative prize weights before the game." : "Check physical tickets, then record your winners."}</p></div><Trophy size={27} /></div>
                {game ? <><div className="prize-table">{game.prizes.map((p, i) => <div key={p.id} className="prize-row"><span className={`prize-icon ${p.name.toLowerCase().includes("house") ? "gold" : ""}`}><Trophy size={18} /></span><div className="grow"><strong>{p.name}</strong><small>{p.winners.length ? p.winners.map(id => game.players.find(player => player.id === id)?.name).join(", ") : "Waiting for a lucky ticket"}</small></div>{manager && status === "setup" ? <label className="weight-label">Weight<input aria-label={`${p.name} weight`} type="number" min={1} max={1000} key={`${p.id}-${p.weight}`} defaultValue={p.weight} onBlur={e => { if (Number(e.target.value) !== p.weight) action({ type: "prize-weight", id: p.id, weight: Number(e.target.value) }); }} /></label> : <span className="weight-value">{Math.round(p.weight / game.prizes.reduce((n, prize) => n + prize.weight, 0) * 100)}%</span>}<strong className="prize-money">{money(amounts[i], settings.currency)}</strong>{manager && (status === "setup" ? <button className="icon-button" aria-label={`Remove ${p.name}`} onClick={() => action({ type: "prize-remove", id: p.id })} disabled={busy}><Trash2 size={16} /></button> : <button className="button small secondary" disabled={!draws.length || busy} onClick={() => { setAward(p); setWinnerIds(p.winners); setVerified(false); }}>{p.winners.length ? "Edit win" : "Award"}</button>)}</div>)}</div>
                  {!game.prizes.length && <p className="empty-note">No prize positions. Add one below, or play just for fun.</p>}
                  {manager && status === "setup" && <form className="inline-form" onSubmit={async e => { e.preventDefault(); if (await action({ type: "prize-add", name: prizeName, weight: prizeWeight })) setPrizeName(""); }}><label className="grow">Custom position<input required value={prizeName} maxLength={60} onChange={e => setPrizeName(e.target.value)} placeholder="e.g. Second full house" /></label><label>Weight<input required type="number" min={1} max={1000} value={prizeWeight} onChange={e => setPrizeWeight(Number(e.target.value))} /></label><button className="button primary" disabled={busy}><Plus size={16} />Add prize</button></form>}
                  <div className="info-note"><ShieldCheck size={17} /><span>100% of ticket value is allocated across positions by weight. Tied winners share a position&apos;s prize; any odd minor unit goes to the first recorded winner. Rewards are tracked here; no payments are collected or sent.</span></div></> : <div className="empty-state"><Trophy size={36} /><h3>Every win deserves a little celebration.</h3><p>Six classic positions are ready to go. Create a game to customize them.</p><button className="button primary" onClick={create} disabled={busy}>Create a game<ArrowRight size={16} /></button></div>}
              </div>}
            </div>

            <div className="history-card"><div className="section-title"><h2><ListOrdered size={18} />Recent calls</h2><span>{draws.length ? "LATEST FIRST" : "YOUR GAME'S LITTLE MEMORY"}</span></div>{draws.length ? <div className="history-numbers">{[...draws].reverse().map((n, i) => <span className={i === 0 ? "first" : ""} key={n}>{String(n).padStart(2, "0")}{i === 0 && <small>LATEST</small>}</span>)}</div> : <div className="history-empty"><span className="history-placeholder">—</span><p>No numbers called. All the luck is still out there.</p></div>}</div>
          </section>

          <aside className="side-column">
            <section className="room-card"><div className="side-card-top"><h2>Your game room</h2><span className={`connection-dot ${connected ? "" : "offline"}`} /></div><div className="room-code-label">ROOM CODE</div><div className="room-code">{game?.id ?? "LET'S PLAY"}{game && <span><Radio size={16} />LIVE ROOM</span>}</div><div className="room-stats"><div><Users size={18} /><strong>{game?.players.length ?? 0}</strong><span>Players</span></div><div><Ticket size={18} /><strong>{totalTickets}</strong><span>Tickets</span></div><div><Hash size={18} /><strong>{settings.maxNumber}</strong><span>Numbers</span></div></div>
              <button className="button share-button" disabled={busy} onClick={() => game ? setModal("share") : create()}><QrCode size={18} />{game ? "Invite players" : "Create your room"}<ArrowRight size={16} /></button><p className="room-footnote">{game ? "One QR code. Everyone in the loop." : "Free to play. Made for being together."}</p>
            </section>

            <section className="side-card prize-summary"><div className="side-card-top"><h2><Trophy size={18} />The prize pot</h2><span className="soft-tag">{game?.prizes.length ?? 6} prizes</span></div><div className="pool-amount">{money(pool, settings.currency)}<span>TOTAL REWARDS</span></div><div className="pot-detail"><span>Ticket price</span><strong>{money(settings.ticketPrice, settings.currency)}<small> / ticket</small></strong></div><div className="mini-prizes">{(game?.prizes ?? defaultPrizes.map((name, i) => ({ id: name, name, weight: 0, winners: [], i }))).map((p, i) => <div key={p.id}><span>{p.name.toLowerCase().includes("house") ? <Crown size={15} className="gold-text" /> : <span className="mini-prize-dot" />}{p.name}</span><strong>{p.winners.length ? <Check size={15} className="win-check" /> : money(amounts[i] ?? 0, settings.currency)}</strong></div>)}</div><button className="text-button" onClick={() => setTab("prizes")}>{manager ? "Manage prizes" : "View prizes & winners"}<ArrowRight size={15} /></button></section>

            <section className="together-card"><div className="decorative-balls"><span>07</span><span>42</span><span>99</span><Sparkles size={17} /></div><h3>Less screen time.<br />More <em>“that&apos;s mine!”</em></h3><p>Keep your physical tickets close.<br />We&apos;ll take care of the calling.</p><span className="made-for"><span />MADE FOR REAL-LIFE FUN</span></section>

            {manager && game && <button className="settings-link" onClick={openSettings}><Settings2 size={17} />Game settings<span>{status === "setup" ? <ChevronRight size={16} /> : <ShieldCheck size={15} />}</span></button>}
            {!game && <form className="join-form" onSubmit={e => { e.preventDefault(); router.push(`/game/${joinCode.trim().toUpperCase()}`); }}><label htmlFor="join-code">Already have a room code?</label><div><input id="join-code" placeholder="Enter 8-character code" value={joinCode} pattern="[a-fA-F0-9]{8}" required maxLength={8} onChange={e => setJoinCode(e.target.value)} /><button className="icon-button" aria-label="Join game"><ArrowRight size={18} /></button></div></form>}
          </aside>
        </div>
        <footer><span><span className="footer-dot" />A little luck. A lot of together.</span><span>{roomId ? <><Wifi size={13} />{connected ? "Connected to your game" : "Reconnecting to your game"}</> : <><ShieldCheck size={13} />Random calls. Real connections.</>}</span></footer>
      </main>

      {(modal || award) && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}><section className="modal" role="dialog" aria-modal="true" tabIndex={-1} aria-labelledby="modal-title"><button className="modal-close icon-button" onClick={close} aria-label="Close dialog"><X size={21} /></button>
        {modal === "settings" && <><span className="modal-symbol"><Settings2 size={25} /></span><h2 id="modal-title">Make it your game.</h2><p className="modal-description">{status === "setup" ? "Set the rules before the first lucky number." : "Settings are locked for this round. Start a new round to change them."}</p><form onSubmit={async e => { e.preventDefault(); if (await action({ type: "settings", settings: draft })) close(); }}><fieldset disabled={status !== "setup" || busy}><label>Game name<input required maxLength={60} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label><div className="form-grid"><label>Maximum number<input required type="number" min={1} max={999} value={draft.maxNumber} onChange={e => setDraft({ ...draft, maxNumber: Number(e.target.value) })} /></label><label>Calling mode<select value={draft.mode} onChange={e => setDraft({ ...draft, mode: e.target.value as Settings["mode"] })}><option value="manual">Manual calling</option><option value="auto">Automatic calling</option></select></label><label>Interval (seconds)<input required type="number" min={2} max={120} value={draft.interval} onChange={e => setDraft({ ...draft, interval: Number(e.target.value) })} /></label><label>Currency<select value={draft.currency} onChange={e => setDraft({ ...draft, currency: e.target.value })}>{["INR", "USD", "GBP", "EUR"].map(c => <option key={c}>{c}</option>)}</select></label><label>Price per ticket<input required type="number" min={0} max={100000} step="0.01" value={draft.ticketPrice / 100} onChange={e => setDraft({ ...draft, ticketPrice: Math.round(Number(e.target.value) * 100) })} /></label></div><button className="button primary full-width" type="submit">Save game settings<Check size={17} /></button></fieldset></form></>}
        {modal === "share" && <><span className="modal-symbol"><QrCode size={25} /></span><h2 id="modal-title">Good company starts here.</h2><p className="modal-description">Scan to watch live calls. No app, no account, just your ticket.</p>{qr && <div className="qr-container"><Image unoptimized src={qr} alt={`Scan to join room ${game?.id}`} width={240} height={240} /></div>}<div className="share-code">{game?.id}</div><label>Player join link<div className="copy-field"><input readOnly value={joinUrl} onFocus={e => e.target.select()} /><button className="icon-button" onClick={copy} aria-label="Copy join link">{copied ? <Check size={18} /> : <Copy size={18} />}</button></div></label><p className="small-note">Local hosting: open the host page using your computer&apos;s Wi-Fi IP address before sharing. Players need the same Wi-Fi. On Vercel, use your public URL.</p><p className="privacy-note"><ShieldCheck size={15} />Players can view the game, never control it. Your manager access stays in this browser; keep this browser&apos;s site data.</p></>}
        {modal === "reset" && <><span className="modal-symbol"><RotateCcw size={25} /></span><h2 id="modal-title">A fresh round of luck?</h2><p className="modal-description">This clears all called numbers and winner records for everyone. Your players, tickets, prize positions, and settings stay. The current round&apos;s history cannot be restored.</p><div className="modal-actions"><button className="button secondary" onClick={close}>Keep playing</button><button className="button primary" disabled={busy} onClick={async () => { if (await action({ type: "reset" })) close(); }}>Start new round<ArrowRight size={16} /></button></div></>}
        {modal === "help" && <><span className="modal-symbol"><Gamepad2 size={25} /></span><h2 id="modal-title">A little guide to a great game.</h2><div className="help-steps"><div><span>1</span><p><strong>Set the scene.</strong>Create a room, choose a number limit (99 by default), add players and set ticket prices and prize positions.</p></div><div><span>2</span><p><strong>Bring everyone in.</strong>Share the QR or join link. Players watch calls on their phones and mark their physical tickets.</p></div><div><span>3</span><p><strong>Let the numbers roll.</strong>Call manually or automatically. Every number is drawn once, and the board remembers them all until a new round.</p></div><div><span>4</span><p><strong>Celebrate the wins.</strong>Verify a claimed ticket against the called numbers, then record its player under Prizes. Multiple winners can share a prize.</p></div></div><p className="small-note">Live views refresh about every second. If all browsers are closed, automatic draws catch up to the saved schedule when someone returns. Pause the game when taking a break.</p></>}
        {award && <><span className="modal-symbol"><Trophy size={25} /></span><h2 id="modal-title">{award.name}: who&apos;s the lucky one?</h2><p className="modal-description">Check each physical ticket against the board, then select the winners. Select more than one for a shared prize, or uncheck all to clear an award.</p><div className="winner-list">{game?.players.map(p => <label key={p.id}><input type="checkbox" checked={winnerIds.includes(p.id)} onChange={e => setWinnerIds(e.target.checked ? [...winnerIds, p.id] : winnerIds.filter(id => id !== p.id))} />{p.name}{winnerIds.includes(p.id) && <span>{money(Math.floor((amounts[game.prizes.findIndex(prize => prize.id === award.id)] ?? 0) / winnerIds.length) + (winnerIds.indexOf(p.id) === 0 ? (amounts[game.prizes.findIndex(prize => prize.id === award.id)] ?? 0) % winnerIds.length : 0), settings.currency)}</span>}</label>)}</div>{!game?.players.length && <p>Add players before recording a winner.</p>}<label className="verify-check"><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} />I have checked the physical tickets and verified this result.</label><button className="button primary full-width" disabled={!verified || busy} onClick={async () => { if (await action({ type: "award", id: award.id, winners: winnerIds, verified })) close(); }}><Check size={17} />Save verified result</button></>}
        {error && <p role="alert" className="modal-error">{error}</p>}
      </section></div>}
    </div>
  );
}

import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DDRAGON_VERSION, SEASON } from '../data'
import { CondMeter } from '../components/Condition'
import { ChampIcon } from '../components/Portraits'
import { GoldGraph } from '../components/GoldGraph'
import { KillFeed } from '../components/KillFeed'
import { ResultBanner, outcomeOf } from '../components/ResultBanner'
import { ScoreboardLck } from '../components/ScoreboardLck'
const Arena3D = lazy(() => import('../components/arena/Arena3D').then((m) => ({ default: m.Arena3D })))
import { MatchIntro } from '../components/MatchIntro'
import { LoadingScreen } from '../components/LoadingScreen'
import { PogReveal } from '../components/PogReveal'
import { prepareChoreo } from '../components/arena/choreo'
import { DRAGON_KEY, FLAT_ART } from '../components/monsters'
import { Btn, Card, fmtDur, k } from '../components/ui'
import { itemIcon, itemName } from '../engine/items'
import { SPELLS, spellIcon, type SpellId } from '../engine/spells'
import type { GameEvent, MatchResult } from '../engine/matchSim'
import { activeEvent, allSeries } from '../engine/calendar'
import { useGame } from '../store/gameStore'
import '../styles/draft.css'
import '../styles/match.css'
import '../styles/bc-theme.css'
import { useBcTheme } from '../theme/useBcTheme'
import { audio } from '../audio/audio'
import { crowd, cueOf, intensity, playCue } from '../audio/matchAudio'

const SPEEDS = [1, 2, 4, 8]
type Side = 'blue' | 'red'
interface Banner { key: number; text: string; side: Side; epic: boolean; icon?: string; title?: string }

/** Broadcast title and icon for an objective event. */
function bannerArt(e: GameEvent): { icon?: string; title?: string } {
  switch (e.type) {
    case 'dragon': return { icon: FLAT_ART[DRAGON_KEY[e.text.match(DRAKE_RE)?.[1] ?? ''] ?? 'fire'], title: e.text.includes('영혼') ? '드래곤 영혼' : '드래곤 처치' }
    case 'elder': return { icon: FLAT_ART.elder, title: '장로 드래곤 처치' }
    case 'baron': return { icon: FLAT_ART.baron, title: '내셔 남작 처치' }
    case 'herald': return { icon: FLAT_ART.herald, title: '협곡의 전령 처치' }
    case 'grubs': return { icon: FLAT_ART.grub, title: '공허 유충 처치' }
    case 'tower': return { title: '포탑 파괴' }
    case 'inhib': return { title: '억제기 파괴' }
    case 'nexus': return { title: '넥서스 파괴' }
    case 'steal': return { title: '오브젝트 스틸!' }
    default: return {}
  }
}

const DRAKE_RE = /(화염|대지|바다|바람|마법공학|화학공학)/
const isBanner = (e: GameEvent) => e.big || e.type === 'baron' || e.type === 'elder'

function ItemSlot({ id }: { id?: number }) {
  return id
    ? <img className="mh-item" src={itemIcon(id, DDRAGON_VERSION)} alt="" title={itemName(id)} loading="lazy" />
    : <span className="mh-item empty" />
}

/** Re-rendered when its frame changes or once per game second (respawn counter), not on every UI tick. */
const PlayerRow = memo(PlayerRowInner, (a, b) => a.r === b.r && a.f === b.f && a.i === b.i && Math.floor(a.t) === Math.floor(b.t))

function PlayerRowInner({ r, f, i, t }: { r: MatchResult; f: MatchResult['frames'][number]; i: number; t: number }) {
  const p = r.parts[i]
  const dead = t >= f.deadFrom[i] && t < f.respawnAt[i]
  const items = f.items[i]
  return (
    <div className={`mh-row ${p.side} ${dead ? 'dead' : ''}`}>
      <div className="mh-portrait">
        <ChampIcon id={p.champId} size={46} />
        <span className="mh-lv">{f.level[i]}</span>
        {dead && <span className="mh-respawn">{Math.max(0, Math.ceil(f.respawnAt[i] - t))}</span>}
      </div>
      {p.spells && <div className="mh-spells">{(p.spells as SpellId[]).filter((sp) => SPELLS[sp]).map((sp) => <img key={sp} src={spellIcon(sp)} alt="" title={SPELLS[sp].name} loading="lazy" />)}</div>}
      <div className="mh-info">
        <div className="mh-name"><b>{p.ign}</b><CondMeter playerId={p.playerId} compact /><span className="mh-kda">{f.kills[i]}/{f.deaths[i]}/{f.assists[i]}</span></div>
        <div className="mh-items">{Array.from({ length: 6 }, (_, s) => <ItemSlot key={s} id={items[s]} />)}</div>
        <div className="mh-econ"><span>CS {f.cs[i]}</span><span className="gold">{k(f.gold[i])}</span><span className="dmg">{k(f.dmg[i])}</span></div>
      </div>
    </div>
  )
}

export function MatchScreen() {
  const { result, go, year, season, live, userTeam } = useGame()
  const bc = useBcTheme()
  const [intro, setIntro] = useState(true)
  const [pog, setPog] = useState(false) // player-of-the-game reveal after the result banner
  const [ready, setReady] = useState(false) // the walk of the game is built in a worker while the opening plays
  useEffect(() => { let live = true; void prepareChoreo(result!).then(() => { if (live) setReady(true) }); return () => { live = false } }, [result])
  const [loading, setLoading] = useState(false) // the champion-card loading screen between the opening and the game
  const timeRef = useRef(0)
  const evPtr = useRef(0)
  const [, force] = useState(0)
  const [playing, setPlaying] = useState(false) // starts when the opening is over
  const [speed, setSpeedRaw] = useState(() => { try { const v = Number(localStorage.getItem('mhSpeed')); return SPEEDS.includes(v) ? v : 1 } catch { return 1 } })
  const setSpeed = (v: number) => { setSpeedRaw(v); try { localStorage.setItem('mhSpeed', String(v)) } catch { /* private mode */ } }
  const [wide, setWide] = useState(() => { try { return localStorage.getItem('mhWide') === '1' } catch { return false } })
  const toggleWide = () => setWide((w) => { try { localStorage.setItem('mhWide', w ? '0' : '1') } catch { /* private mode */ } return !w })
  const [fx, setFx] = useState(() => { try { return localStorage.getItem('mhFx') !== '0' } catch { return true } })
  const toggleFx = () => setFx((v) => { try { localStorage.setItem('mhFx', v ? '0' : '1') } catch { /* private mode */ } return !v })
  const [banner, setBanner] = useState<Banner | null>(null)
  const r = result!
  const end = r.duration

  const fbRef = useRef(false)
  const outcome0 = useRef<boolean | null>(null)
  useEffect(() => {
    audio.unlock()
    const c = crowd(); let lastLv = 0
    const id = setInterval(() => { if (playing && Date.now() - lastLv > 500) { lastLv = Date.now(); c.level(intensity(r, timeRef.current)) } }, 600)
    return () => { clearInterval(id); c.stop() }
  }, [playing, r])
  useEffect(() => {
    let last = performance.now(), raf = 0, lastUi = 0, lastDrawn = -1
    const loop = (now: number) => {
      const dt = Math.max(0, (now - last) / 1000); last = now // rAF timestamps can precede performance.now() taken when the effect started: a negative step pushed the clock below 0 and crashed the render
      if (playing && timeRef.current < end) timeRef.current = Math.max(0, Math.min(end, timeRef.current + dt * 10 * speed)) // 1x: 1 game minute = 6 real seconds
      // events that just happened: show the latest important one as a banner
      let pick: GameEvent | null = null
      while (evPtr.current < r.events.length && r.events[evPtr.current].t <= timeRef.current) {
        const e = r.events[evPtr.current++]
        if (e.t > timeRef.current - 3 && speed <= 4) { const cue = cueOf(e, fbRef.current); if (cue) { playCue(cue); if (e.type === 'kill') fbRef.current = true } } else if (e.type === 'kill') fbRef.current = true // events skipped over stay silent
        if (isBanner(e) && e.type !== 'kill') pick = e
      }
      if (pick) {
        setBanner({ key: evPtr.current, text: pick.text, side: pick.side, ...bannerArt(pick), epic: ['baron', 'elder', 'nexus', 'inhib', 'steal'].includes(pick.type) || ['throw', 'smite', 'laststand', 'outplay', 'multikill'].includes(pick.rare ?? '') })
      }
      if (now - lastUi > 200 && timeRef.current !== lastDrawn) { lastUi = now; lastDrawn = timeRef.current; force((x) => x + 1) } // a paused or finished game has nothing new to draw
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, end, r])
  useEffect(() => {
    if (!banner) return
    const id = setTimeout(() => setBanner(null), 3200)
    return () => clearTimeout(id)
  }, [banner])

  const finishedNow = timeRef.current >= end
  useEffect(() => { if (finishedNow && outcome0.current !== null) playCue(outcome0.current ? 'win' : 'lose') }, [finishedNow]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!finishedNow) return
    const id = setTimeout(() => setPog(true), 2800)
    return () => clearTimeout(id)
  }, [finishedNow])

  const endIntro = useCallback(() => { setIntro(false); setLoading(true) }, [])
  const endLoading = useCallback(() => { setLoading(false); setPlaying(true) }, [])
  /** Jump to game second `to` (rewind or fast-forward): the event pointer follows and nothing in between is announced. */
  const seek = (to: number) => {
    const v = Math.max(0, Math.min(end, to)); timeRef.current = v
    let i = 0; while (i < r.events.length && r.events[i].t <= v) i++
    evPtr.current = i; setBanner(null); force((x) => x + 1)
  }
  const marks = useMemo(() => r.events.filter((e) => e.big || ['dragon', 'baron', 'elder', 'herald', 'nexus', 'inhib'].includes(e.type)).map((e) => ({ t: e.t, side: e.side, kind: e.type })), [r])
  const skip = () => { timeRef.current = end; evPtr.current = r.events.length; setBanner(null) }

  const t = timeRef.current
  const fi = Math.max(0, Math.min(r.frames.length - 1, Math.floor(t / 10)))
  const f = r.frames[fi]
  const sec = Math.floor(t)
  const feed = useMemo(() => r.events.filter((e) => e.t <= t).slice(-40).reverse(), [r, sec]) // eslint-disable-line react-hooks/exhaustive-deps
  const drakes = useMemo(() => {
    const of = (side: Side) => r.events.filter((e) => e.type === 'dragon' && e.side === side && e.t <= t && e.text.includes('드래곤 처치')).map((e) => DRAGON_KEY[e.text.match(DRAKE_RE)?.[1] ?? ''] ?? 'fire')
    return { blue: of('blue'), red: of('red') }
  }, [r, sec]) // eslint-disable-line react-hooks/exhaustive-deps
  const finished = t >= end
  const series = season ? allSeries(season.cal).find((x) => x.id === live?.seriesId) : undefined
  outcome0.current = userTeam ? (r.winner === 'blue' ? r.blueTeamId : r.redTeamId) === userTeam : null
  const outcome = userTeam ? outcomeOf(r, userTeam, (live?.games ?? []).map((g) => g.winner), series?.bestOf ?? 3) : null

  // broadcast-style versus bar: blue value | label with share bar | red value
  const stat = (label: string, a: number | string, b: number | string, na = Number(a) || 0, nb = Number(b) || 0) => {
    const tot = na + nb, pct = tot > 0 ? (na / tot) * 100 : 50
    return (
      <div className="mh-vs">
        <b className="blue">{a}</b>
        <span className="mid"><small>{label}</small><i style={{ ['--p' as string]: `${pct}%` }} /></span>
        <b className="red">{b}</b>
      </div>
    )
  }

  return (
    <div className={`lol mh-wrap ${wide ? 'wide' : ''}`} data-bc={bc.theme}>
      {intro && <MatchIntro blue={r.blueTeamId} red={r.redTeamId} year={SEASON + year} stage={season ? activeEvent(season.cal).name : 'LCK'} wordmark={bc.wordmark} game={(live?.games.length ?? 0) + 1} onDone={endIntro} />}
      {pog && finishedNow && <PogReveal r={r} onDone={() => go('post')} />}
      {loading && <LoadingScreen r={r} game={(live?.games.length ?? 0) + 1} onDone={endLoading} />}
      <ScoreboardLck r={r} f={f} t={t} drakes={drakes} label={bc.label} game={(live?.games.length ?? 0) + 1} />

      {finished && outcome && <ResultBanner o={outcome} overlay onClick={() => go('post')} />}
      <div className="mh-controls">
        <Btn kind="ghost" onClick={() => setPlaying((p) => !p)}>{playing ? '⏸ 일시정지' : '▶ 재생'}</Btn>
        {SPEEDS.map((s) => <Btn key={s} kind={speed === s ? 'primary' : 'ghost'} onClick={() => setSpeed(s)}>{s}x</Btn>)}
        <Btn kind="ghost" onClick={skip}>⏭ 스킵</Btn>
        <Btn kind={fx ? 'primary' : 'ghost'} onClick={toggleFx}>{fx ? '✨ 이펙트 켬' : '이펙트 끔'}</Btn>
        <Btn kind={wide ? 'primary' : 'ghost'} onClick={toggleWide}>{wide ? '↙ 기본 화면' : '⛶ 큰화면'}</Btn>
        <div className="ml-auto"><Btn disabled={!finished} onClick={() => go('post')}>{finished ? '경기 결과 보기' : '경기 진행 중...'}</Btn></div>
      </div>

      <div className="mh-seek">
        <button onClick={() => seek(timeRef.current - 30)} title="30초 뒤로">⏪ 30</button>
        <div className="mh-track">
          <input type="range" min={0} max={Math.floor(end)} value={Math.floor(t)} onChange={(e) => seek(Number(e.target.value))} aria-label="경기 시간" />
          {marks.map((m, i) => <i key={i} className={`${m.side} ${m.kind}`} style={{ left: `${(m.t / end) * 100}%` }} title={fmtDur(m.t)} />)}
        </div>
        <button onClick={() => seek(timeRef.current + 30)} title="30초 앞으로">30 ⏩</button>
        <span className="mh-seek-t">{fmtDur(t)} / {fmtDur(end)}</span>
      </div>

      <div className={`mh-main ${wide ? 'wide' : ''}`}>
        <div className="mh-panel">{[0, 1, 2, 3, 4].map((i) => <PlayerRow key={i} r={r} f={f} i={i} t={t} />)}</div>
        <div className="mh-center">
          <div className="mh-map">
            {ready ? <Suspense fallback={<div style={{ height: 520 }} />}><Arena3D result={r} timeRef={timeRef} topDown={wide} effects={fx} /></Suspense> : <div style={{ height: 520, display: 'grid', placeItems: 'center', color: '#8190b8' }}>경기장 준비 중…</div>}
            <KillFeed r={r} t={t} speed={speed} />
          </div>
          {banner && (
            <div key={banner.key} className={`mh-banner ${banner.side} ${banner.epic ? 'epic' : ''} ${banner.icon || banner.title ? 'rich' : ''}`}>
              {banner.icon && <img src={banner.icon} alt="" />}
              <span>{banner.title && <small>{banner.title}</small>}<b>{banner.text}</b></span>
            </div>
          )}
        </div>
        <div className="mh-panel">{[5, 6, 7, 8, 9].map((i) => <PlayerRow key={i} r={r} f={f} i={i} t={t} />)}</div>
      </div>

      <div className="mh-bottom">
        <Card title="글로벌 골드 차이 (블루 − 레드)"><GoldGraph result={r} upTo={t} /></Card>
        <Card title="팀 현황">
          <div className="mh-vs-list">
            {stat('글로벌 골드', k(f.teamGold[0]), k(f.teamGold[1]), f.teamGold[0], f.teamGold[1])}
            {stat('킬', f.teamKills[0], f.teamKills[1])}{stat('타워', f.towers[0], f.towers[1])}{stat('드래곤', f.dragons[0], f.dragons[1])}{stat('전령', f.heralds[0], f.heralds[1])}{stat('바론', f.barons[0], f.barons[1])}{stat('유충', f.grubs[0], f.grubs[1])}
          </div>
        </Card>
        <Card title="이벤트 로그" className="mh-log">
          <ul className="space-y-1 text-xs">
            {feed.map((e, i) => (
              <li key={i} className={`flex items-center gap-2 ${e.type === 'item' ? 'text-zinc-500' : e.type === 'quirk' ? 'text-fuchsia-300' : e.type === 'tp' ? 'text-violet-300' : e.big ? 'font-bold text-amber-300' : e.side === 'blue' ? 'text-sky-200' : 'text-red-200'}`}>
                <span className="w-10 shrink-0 text-zinc-500">{fmtDur(e.t)}</span>
                {e.killer !== undefined && <ChampIcon id={r.parts[e.killer].champId} size={16} />}<span>{e.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="text-center text-[11px] text-zinc-600">패치 {r.patchId} · 시드 {r.seed}</p>
    </div>
  )
}

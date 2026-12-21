"use client";

import { useMemo, useState } from "react";
import { Gauge, Route, Volume2 } from "lucide-react";
import { GENERIC_COMPACT_HEV } from "@/lib/model/vehicle-physics";
import { buildSpeedCues } from "@/lib/optimizer/cues";
import { buildSegments, constantSpeedPlan, cruiseBand, optimizeSpeedProfile, type ProfilePoint, type SpeedPlan } from "@/lib/optimizer/speed-profile";
import { breakEvenValueOfTime } from "@/lib/optimizer/sweet-spot";
import { parseRouteProfileCsv } from "@/lib/route/profile-parser";

/** Perfil de demostración sintético: llano, puerto del 5 %, tramo a 100, bajada y llano. No es una carretera real. */
function demoProfile(): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  for (let d = 0; d <= 40_000; d += 250) {
    const elevationM = d <= 10_000 ? 700 : d <= 18_000 ? 700 + (d - 10_000) * 0.05 : d <= 20_000 ? 1100 : d <= 28_000 ? 1100 - (d - 20_000) * 0.05 : 700 + (d - 28_000) * 0.005;
    points.push({ distanceM: d, elevationM, speedLimitKph: d > 18_000 && d <= 20_000 ? 100 : 120 });
  }
  return points;
}

const MODES = [
  { id: "consumo", label: "Consumo", valueOfTime: 0 },
  { id: "equilibrio", label: "Equilibrio", valueOfTime: 15 },
  { id: "tiempo", label: "Tiempo", valueOfTime: 60 },
] as const;

export function SpeedOptimizerPanel() {
  const [profile, setProfile] = useState<{ name: string; points: ProfilePoint[] }>({ name: "Perfil sintético de demostración", points: demoProfile() });
  const [error, setError] = useState<string | null>(null);
  const [price, setPrice] = useState(1.55);
  const [setSpeed, setSetSpeed] = useState(120);
  const [valueOfTime, setValueOfTime] = useState(15);
  const [hover, setHover] = useState<number | null>(null);

  const result = useMemo(() => {
    try {
      const vehicle = GENERIC_COMPACT_HEV;
      const segments = buildSegments(profile.points, 200);
      const band = cruiseBand(setSpeed, 8);
      const objective = { fuelPriceEurPerL: price, valueOfTimeEurPerH: valueOfTime };
      const baseline = constantSpeedPlan(vehicle, segments, setSpeed, objective);
      const plan = optimizeSpeedProfile(vehicle, segments, band, objective);
      return { plan, baseline, cues: buildSpeedCues(plan.segments), breakEven: breakEvenValueOfTime(vehicle, setSpeed - 10, setSpeed, price), error: null };
    } catch (reason) {
      return { error: reason instanceof Error ? reason.message : "No se pudo optimizar." };
    }
  }, [profile, price, setSpeed, valueOfTime]);

  async function loadProfile(file: File) {
    try {
      const parsed = parseRouteProfileCsv(await file.text());
      if (parsed.points.length < 2) throw new Error("El perfil necesita al menos dos puntos válidos.");
      setProfile({ name: file.name, points: parsed.points });
      setError(parsed.rejectedRows.length ? `${parsed.rejectedRows.length} filas descartadas` : null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo leer el perfil.");
    }
  }

  function speak(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "es-ES";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  const ok = result.error === null && "plan" in result;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div><p className="eyebrow">Optimizador de consigna</p><h2 className="mt-1 text-lg font-semibold">{profile.name}</h2></div>
        <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs text-amber-200">Modelo genérico sin calibrar · orientativo</span>
      </div>

      <div className="grid gap-4 border-b border-white/10 p-5 md:grid-cols-4">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
          <Route size={16} /> Cargar perfil CSV
          <input className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => event.target.files?.[0] && loadProfile(event.target.files[0])} />
        </label>
        <Field label={`Consigna máxima: ${setSpeed} km/h`}><input type="range" min={90} max={130} step={1} value={setSpeed} onChange={(e) => setSetSpeed(Number(e.target.value))} className="w-full accent-emerald-400" /></Field>
        <Field label={`Precio: ${price.toFixed(2)} €/L`}><input type="range" min={1.2} max={2.2} step={0.01} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="w-full accent-emerald-400" /></Field>
        <Field label={`Valor de tu hora: ${valueOfTime} €/h`}>
          <div className="flex gap-1">{MODES.map((mode) => <button key={mode.id} type="button" onClick={() => setValueOfTime(mode.valueOfTime)} className={`flex-1 rounded-lg px-2 py-1 text-xs ${valueOfTime === mode.valueOfTime ? "bg-emerald-400 text-[#071019]" : "bg-white/5 text-slate-300"}`}>{mode.label}</button>)}</div>
          <input type="range" min={0} max={60} step={1} value={valueOfTime} onChange={(e) => setValueOfTime(Number(e.target.value))} className="mt-2 w-full accent-emerald-400" />
        </Field>
        {error && <p className="text-xs text-amber-200 md:col-span-4">{error}</p>}
      </div>

      {!ok && <p className="p-5 text-sm text-red-300">{result.error}</p>}
      {ok && <>
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Combustible neto" value={`${result.plan.totals.netFuelL.toFixed(2)} L`} delta={pct(result.plan.totals.netFuelL, result.baseline.totals.netFuelL)} detail={`Fijo a ${setSpeed}: ${result.baseline.totals.netFuelL.toFixed(2)} L`} />
          <Stat label="Tiempo" value={`${(result.plan.totals.timeS / 60).toFixed(1)} min`} delta={pct(result.plan.totals.timeS, result.baseline.totals.timeS)} detail={`Fijo: ${(result.baseline.totals.timeS / 60).toFixed(1)} min`} />
          <Stat label="Coste total" value={`${(price * result.plan.totals.netFuelL + (valueOfTime * result.plan.totals.timeS) / 3600).toFixed(2)} €`} detail="Combustible + tiempo valorado" />
          <Stat label={`Compensa ${setSpeed - 10}→${setSpeed} si tu hora vale más de`} value={`${result.breakEven.toFixed(1)} €/h`} detail="Llano, consumo estacionario" />
        </div>
        <ProfileChart plan={result.plan} baseline={result.baseline} hover={hover} onHover={setHover} />
        <div className="border-t border-white/10 p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Gauge size={16} className="text-emerald-300" /> Avisos de consigna</p>
          <ol className="space-y-2">
            {result.cues.map((cue) => <li key={cue.changeAtM} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#091521] px-4 py-3 text-sm">
              <span><span className="mr-3 tabular-nums text-slate-400">km {(cue.announceAtM / 1000).toFixed(1)}</span>{cue.voiceText}</span>
              <button type="button" aria-label="Escuchar aviso" onClick={() => speak(cue.voiceText)} className="rounded-lg p-1 text-slate-300 hover:bg-white/10"><Volume2 size={16} /></button>
            </li>)}
          </ol>
        </div>
      </>}
    </div>
  );
}

function pct(value: number, reference: number): string {
  const change = ((value - reference) / reference) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)} %`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className="mb-1 text-xs text-slate-400">{label}</p>{children}</div>;
}

function Stat({ label, value, detail, delta }: { label: string; value: string; detail: string; delta?: string }) {
  return <div className="rounded-xl border border-white/10 bg-[#091521] p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums">{value}{delta && <span className="ml-2 text-xs font-normal text-slate-400">{delta}</span>}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div>;
}

const W = 900;
const PAD = { left: 48, right: 16 };
const ELEV_H = 110;
const SPEED_H = 150;

function ProfileChart({ plan, baseline, hover, onHover }: { plan: SpeedPlan; baseline: SpeedPlan; hover: number | null; onHover: (index: number | null) => void }) {
  const segs = plan.segments;
  const total = segs.reduce((sum, s) => sum + s.lengthM, 0);
  const elevations: number[] = [];
  let elevation = 0;
  segs.forEach((s) => {
    elevations.push(elevation);
    elevation += (s.gradePct / 100) * s.lengthM;
  });
  elevations.push(elevation);
  const minE = Math.min(...elevations);
  const maxE = Math.max(...elevations);
  const speeds = [...segs.map((s) => s.speedKph), ...baseline.segments.map((s) => s.speedKph)];
  const minV = Math.floor(Math.min(...speeds) / 5) * 5 - 5;
  const maxV = Math.ceil(Math.max(...speeds) / 5) * 5 + 2;
  const x = (m: number) => PAD.left + ((m - segs[0].startM) / total) * (W - PAD.left - PAD.right);
  const yE = (e: number) => 10 + (1 - (e - minE) / Math.max(1, maxE - minE)) * (ELEV_H - 20);
  const yV = (v: number) => 10 + (1 - (v - minV) / (maxV - minV)) * (SPEED_H - 30);
  const step = (list: { startM: number; lengthM: number; speedKph: number }[]) => list.map((s, i) => `${i === 0 ? "M" : "L"}${x(s.startM)},${yV(s.speedKph)} L${x(s.startM + s.lengthM)},${yV(s.speedKph)}`).join(" ");
  const elevPath = `M${x(segs[0].startM)},${ELEV_H} ` + elevations.map((e, i) => `L${x(i < segs.length ? segs[i].startM : segs[segs.length - 1].startM + segs[segs.length - 1].lengthM)},${yE(e)}`).join(" ") + ` L${x(segs[0].startM + total)},${ELEV_H} Z`;
  const ticks = [minV + 5, Math.round((minV + maxV) / 2 / 5) * 5, maxV - 2].filter((v, i, a) => a.indexOf(v) === i);
  const hovered = hover !== null ? segs[hover] : null;

  function handleMove(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const m = segs[0].startM + ((px - PAD.left) / (W - PAD.left - PAD.right)) * total;
    const index = segs.findIndex((s) => m >= s.startM && m < s.startM + s.lengthM);
    onHover(index >= 0 ? index : null);
  }

  return (
    <div className="relative px-5 pb-5">
      <div className="mb-2 flex gap-4 text-xs text-slate-400">
        <span><span className="mr-1.5 inline-block h-0.5 w-4 align-middle bg-emerald-400" />Consigna recomendada</span>
        <span><span className="mr-1.5 inline-block h-0.5 w-4 align-middle border-t-2 border-dashed border-slate-500" />Crucero fijo</span>
      </div>
      <svg viewBox={`0 0 ${W} ${ELEV_H + SPEED_H + 10}`} className="w-full" onMouseMove={handleMove} onMouseLeave={() => onHover(null)} role="img" aria-label="Perfil de elevación y consigna de velocidad por tramo">
        <text x={4} y={14} fill="#94a3b8" fontSize="11">Altitud relativa</text>
        <path d={elevPath} fill="#1e3a4c" />
        <g transform={`translate(0 ${ELEV_H + 10})`}>
          {ticks.map((t) => <g key={t}><line x1={PAD.left} x2={W - PAD.right} y1={yV(t)} y2={yV(t)} stroke="#1f2f3d" /><text x={PAD.left - 6} y={yV(t) + 4} textAnchor="end" fill="#94a3b8" fontSize="11">{t}</text></g>)}
          <path d={step(baseline.segments)} fill="none" stroke="#64748b" strokeWidth={2} strokeDasharray="5 4" />
          <path d={step(segs)} fill="none" stroke="#34d399" strokeWidth={2} />
          <text x={PAD.left} y={SPEED_H - 6} fill="#94a3b8" fontSize="11">0 km</text>
          <text x={W - PAD.right} y={SPEED_H - 6} textAnchor="end" fill="#94a3b8" fontSize="11">{(total / 1000).toFixed(1)} km</text>
        </g>
        {hovered && <line x1={x(hovered.startM + hovered.lengthM / 2)} x2={x(hovered.startM + hovered.lengthM / 2)} y1={0} y2={ELEV_H + SPEED_H} stroke="#cbd5e1" strokeOpacity={0.4} />}
      </svg>
      {hovered && <div className="pointer-events-none absolute right-6 top-8 rounded-lg border border-white/10 bg-[#071019]/95 px-3 py-2 text-xs text-slate-200">
        <p>km {(hovered.startM / 1000).toFixed(1)} · pendiente {hovered.gradePct.toFixed(1)} %</p>
        <p>Consigna {hovered.speedKph} km/h · fijo {baseline.segments[hover ?? 0]?.speedKph} km/h</p>
        {hovered.speedLimitKph !== undefined && <p>Límite {hovered.speedLimitKph} km/h</p>}
      </div>}
    </div>
  );
}

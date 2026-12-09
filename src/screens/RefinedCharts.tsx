import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import { isOver } from '../logic/over';
import { monthPeriod } from '../logic/period';
import type { YearMonth } from '../logic/yearInsights';
import { appLocale } from '../logic/locale';
import { type as t, space, type Palette } from '../ui/theme';
import { tr, trn } from '../i18n';
import { ChartCard, MonthTaps, categoryTotals, rowsSummary, useChartWidth, type Money, type OnMonth } from './chartKit';
import { rowsTakeaway } from '../logic/takeaway';

/**
 * Refined's Insights: a range of mountains at dusk. Each budget (or month) is a peak as tall as what was spent; a
 * band of mist sits at its budget, and a peak rising above the mist is tipped in red.
 */

type Row = { name: string; planned: number; spent: number; id?: string };

export function RefinedMonth({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const budgets = categoryTotals(month).filter((c) => c.planned > 0).sort((a, b) => b.planned - a.planned).slice(0, 8);
  if (!budgets.length) return null;
  // Tallest budgets in the middle, smaller ones toward the edges, like a real range.
  const rows: Row[] = [];
  budgets.forEach((r, i) => (i % 2 ? rows.push(r) : rows.unshift(r)));
  // The sun sinks as the month goes on.
  const period = monthPeriod(month.id);
  const passed = Math.min(1, Math.max(0, (Date.now() - period.start.getTime()) / (period.end.getTime() - period.start.getTime() + 86400000)));
  return (
    <Range
      id="m"
      rows={rows}
      sun={passed}
      title={tr('A range of budgets')}
      caption={tr('Each mountain is a budget, as tall as what you’ve spent. The mist marks its budget; a peak above the mist turns red.')}
      p={p}
      money={money}
      short={(r) => r.name.split(/[\s&]+/)[0]}
    />
  );
}

export function RefinedYear({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const rows = months
    .filter((m) => m.exists && (m.spent > 0 || m.planned > 0))
    .map((m) => ({ name: new Date(Number(m.monthId.slice(0, 4)), Number(m.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'short' }), planned: m.planned, spent: m.spent, id: m.monthId }));
  if (!rows.length) return null;
  return (
    <Range
      id="y"
      rows={rows}
      sun={0.75}
      compact
      title={tr('The year as a mountain ridge')}
      caption={tr('Each month is a peak as tall as what you spent; the mist marks that month’s budget.')}
      p={p}
      money={money}
      short={(r) => r.name}
      onMonth={onMonth}
    />
  );
}

/** Rock colours for the peaks, dusky slate blues, alternating so neighbours stand apart. */
const ROCK = ['#36434F', '#2C3741', '#3D4B57', '#313D48', '#404F5B', '#2F3A44'];
const RED = '#E2584E';

function Range({ id, rows, sun, title, caption, p, money, short, compact = false, onMonth }: { id: string; rows: Row[]; sun: number; title: string; caption: string; p: Palette; money: Money; short: (r: Row) => string; compact?: boolean; onMonth?: OnMonth }) {
  const W = useChartWidth();
  // The year's twelve exact amounts sit on two staggered rows, so neighbours never overlap.
  const H = compact ? 248 : 236;
  const ground = H - (compact ? 52 : 40);
  const top = 26;
  const n = rows.length;
  const step = W / n;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.planned))) * 1.08;
  const Y = (v: number) => ground - (v / max) * (ground - top);
  const g = (name: string) => `${name}-${id}`;
  // A steady jitter, so the ridges look natural but never move between renders.
  const jitter = (i: number, k: number) => (((i * 37 + k * 17) % 11) - 5) * 0.9;
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
  const over = rows.filter((r) => r.planned > 0 && isOver(r.spent, r.planned));
  // The year names only its three furthest-over months; twelve exact amounts would crowd the ridge.
  const named = new Set(compact ? [...over].sort((a, b) => b.spent - b.planned - (a.spent - a.planned)).slice(0, 3).map((r) => r.name) : rows.map((r) => r.name));
  // Taller peaks drawn first, so smaller ones stand in front of them.
  const order = rows.map((r, i) => ({ r, i })).sort((a, b) => b.r.spent - a.r.spent);
  const sunY = lerp(top + 6, ground - 6, sun);
  const far = Array.from({ length: 13 }, (_, k) => `${(k / 12) * W},${ground - 40 - ((k * 29) % 23) - (k % 3) * 6}`).join(' L ');
  return (
    <ChartCard title={title} takeaway={rowsTakeaway(rows, money, compact ? 'month' : 'category')} caption={caption} summary={rowsSummary(rows, money)} p={p}>
      <View>
      <Svg width={W} height={H}>
        <Defs>
          <LinearGradient id={g('sky')} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#34435A" />
            <Stop offset="0.55" stopColor="#B9805F" />
            <Stop offset="1" stopColor="#EBC79C" />
          </LinearGradient>
          <LinearGradient id={g('mist')} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.55} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id={g('ground')} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#262F37" />
            <Stop offset="1" stopColor="#1C232A" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} rx={12} fill={`url(#${g('sky')})`} />
        <Circle cx={W * 0.78} cy={sunY} r={30} fill="#F7D9A8" fillOpacity={0.18} />
        <Circle cx={W * 0.78} cy={sunY} r={18} fill="#F9DFB2" fillOpacity={0.95} />
        {/* A faint far range for depth. */}
        <Path d={`M 0 ${ground} L ${far} L ${W} ${ground} Z`} fill="#6A6E7A" fillOpacity={0.45} />
        {order.map(({ r, i }) => {
          if (r.spent <= 0) return null;
          const cx = i * step + step / 2;
          const half = step * (compact ? 0.85 : 0.95);
          const peak = Y(r.spent);
          const at = (f: number) => lerp(ground, peak, f);
          const left = [
            [cx - half, ground],
            [cx - half * 0.6, at(0.5) + jitter(i, 1)],
            [cx - half * 0.32, at(0.72) + jitter(i, 2)],
            [cx - half * 0.12, at(0.9)],
          ];
          const right = [
            [cx + half * 0.16, at(0.86)],
            [cx + half * 0.38, at(0.7) + jitter(i, 3)],
            [cx + half * 0.66, at(0.45) + jitter(i, 4)],
            [cx + half, ground],
          ];
          const shape = [...left, [cx, peak], ...right].map(([x, y]) => `${x},${y}`).join(' L ');
          const shade = [[cx, peak], ...right, [cx + half * 0.05, ground]].map(([x, y]) => `${x},${y}`).join(' L ');
          const out = r.planned > 0 && isOver(r.spent, r.planned);
          // The part above the mist: a cap following the slopes near the peak.
          const mistY = r.planned > 0 ? Y(r.planned) : null;
          const capH = mistY !== null ? mistY - peak : 0;
          const slopeL = (half * 0.12) / (ground - peak) / 0.1;
          const slopeR = (half * 0.16) / (ground - peak) / 0.14;
          return (
            <G key={r.name}>
              <Path d={`M ${shape} Z`} fill={ROCK[i % ROCK.length]} />
              <Path d={`M ${shade} Z`} fill="#000000" fillOpacity={0.22} />
              {out && capH > 1 && (
                <Path d={`M ${cx - capH * slopeL} ${mistY} L ${cx} ${peak} L ${cx + capH * slopeR} ${mistY} Z`} fill={RED} />
              )}
            </G>
          );
        })}
        {/* Mist at each budget, over the mountains. */}
        {rows.map((r, i) =>
          r.planned > 0 ? <Rect key={`mist-${r.name}`} x={i * step - step * 0.12} y={Y(r.planned) - 9} width={step * 1.24} height={18} rx={9} fill={`url(#${g('mist')})`} /> : null,
        )}
        <Rect x={0} y={ground} width={W} height={H - ground} fill={`url(#${g('ground')})`} />
        {rows.map((r, i) => {
          const cx = i * step + step / 2;
          const out = r.planned > 0 && isOver(r.spent, r.planned);
          // Narrow peaks (the year) drop the currency sign to make room; amounts are never rounded.
          const amount = (v: number) => (compact ? v.toFixed(2) : money(v));
          const value = out ? `+${amount(r.spent - r.planned)}` : amount(r.spent);
          return (
            <G key={`label-${r.name}`}>
              <SvgText x={cx} y={ground + 15} textAnchor="middle" fill="#C9CED2" fontSize={compact ? 9 : 10}>{short(r)}</SvgText>
              {named.has(r.name) && <SvgText x={compact && i === 0 ? 2 : compact && i === n - 1 ? W - 2 : cx} y={ground + 29 + (compact && i % 2 ? 11 : 0)} textAnchor={compact && i === 0 ? 'start' : compact && i === n - 1 ? 'end' : 'middle'} fill={out ? '#FF9C90' : '#F5F0EA'} fontSize={compact ? 8.5 : 10} fontWeight="700">{value}</SvgText>}
            </G>
          );
        })}
      </Svg>
      <MonthTaps slots={rows.map((r) => r.id ?? null)} height={H} onMonth={onMonth} />
      </View>
      <Text style={[t.body, { color: over.length ? p.negative : p.text, fontWeight: '600', textAlign: 'center', marginTop: space.md }]}>
        {over.length ? trn(over.length, '{n} peak above the mist', '{n} peaks above the mist') : tr('Every peak is under the mist')}
      </Text>
    </ChartCard>
  );
}

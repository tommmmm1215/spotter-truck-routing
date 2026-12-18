import { CloudRain, Snowflake, Wind } from 'lucide-react';
import { fmtNum } from '../../lib/format';
import { tierLabel } from '../../lib/risk';
import type { Risk, Tier, Weather } from '../../types';

const ITEMS = [
  { label: 'Wind', Icon: Wind, value: (w: Weather) => fmtNum(w.wind_mph, 0), unit: 'mph', tier: (r: Risk) => r.wind_tier },
  { label: 'Rain', Icon: CloudRain, value: (w: Weather) => fmtNum(w.rain_inhr, 2), unit: 'in/hr', tier: (r: Risk) => r.rain_tier },
  { label: 'Snow', Icon: Snowflake, value: (w: Weather) => fmtNum(w.snow_inhr, 2), unit: 'in/hr', tier: (r: Risk) => r.snow_tier },
] as const;

/**
 * Wind, rain and snow at one checkpoint. A reading above Low takes its tier colour, so the
 * condition that drives the risk stands out without reading every number.
 */
export default function WeatherReadings({ weather, risk }: { weather: Weather; risk: Risk | null }) {
  return (
    <span className="num inline-flex items-center gap-2.5 text-[11px]">
      {ITEMS.map(({ label, Icon, value, unit, tier }) => {
        const t: Tier | undefined = risk ? tier(risk) : undefined;
        const hot = t != null && t > 0;
        return (
          <span
            key={label}
            className={`inline-flex items-center gap-0.5 ${hot ? 'font-bold' : 'text-ink-3'}`}
            style={hot ? { color: `var(--tier-${t}-text)` } : undefined}
            title={`${label} ${value(weather)} ${unit} · ${tierLabel(t)}`}
          >
            <Icon size={11} aria-label={label} />
            {value(weather)}
          </span>
        );
      })}
    </span>
  );
}

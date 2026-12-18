import { useState } from 'react';
import ReactApexChart from 'react-apexcharts';
import type { ApexOptions } from 'apexcharts';

// One-series charts only (counts per day, amount per category). With a single
// series there is no legend; the title names the measure. Every chart has a
// table view so values never depend on reading the graphic.

const SERIES = '#0D9488'; // brand teal, 4.5:1+ on white
const TEXT_SECONDARY = '#64748B';
const GRID = '#EEF2F6';

interface Props {
  type: 'bar' | 'area';
  categories: string[];
  values: number[];
  seriesName: string;
  horizontal?: boolean;
  height?: number;
  format?: (v: number) => string;
  /** Header for the category column in table view. */
  categoryLabel?: string;
}

const SimpleChart = ({ type, categories, values, seriesName, horizontal, height = 280, format = (v) => String(v), categoryLabel = 'Category' }: Props) => {
  const [asTable, setAsTable] = useState(false);

  const options: ApexOptions = {
    chart: { type, toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'Inter, sans-serif', animations: { enabled: false } },
    colors: [SERIES],
    plotOptions: {
      bar: {
        horizontal,
        borderRadius: 4,
        borderRadiusApplication: 'end',
        columnWidth: '55%',
        barHeight: '60%',
      },
    },
    stroke: type === 'area' ? { width: 2, curve: 'straight' } : { width: 0 },
    fill: type === 'area' ? { type: 'gradient', gradient: { opacityFrom: 0.22, opacityTo: 0.02 } } : { opacity: 1 },
    // Apex reads markers.hover.size for every chart type, so never leave it undefined.
    markers: { size: 0, hover: { size: type === 'area' ? 5 : 0 } },
    dataLabels: { enabled: false },
    grid: { borderColor: GRID, strokeDashArray: 0, xaxis: { lines: { show: !!horizontal } }, yaxis: { lines: { show: !horizontal } } },
    xaxis: {
      categories,
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { style: { colors: TEXT_SECONDARY, fontSize: '11px' }, formatter: horizontal ? (v: string) => format(Number(v)) : undefined, hideOverlappingLabels: true },
      crosshairs: { show: type === 'area' },
      tooltip: { enabled: false },
    },
    yaxis: {
      labels: { style: { colors: TEXT_SECONDARY, fontSize: '11px' }, formatter: horizontal ? undefined : (v: number) => format(v), maxWidth: 180 },
      min: 0,
      forceNiceScale: true,
    },
    tooltip: { shared: type === 'area', intersect: false, y: { formatter: (v: number) => format(v) } },
    legend: { show: false },
    states: { hover: { filter: { type: 'darken' } } },
  };

  return (
    <div>
      <div className="mb-1 flex justify-end">
        <button onClick={() => setAsTable((v) => !v)} className="text-xs font-medium text-primary hover:underline">
          {asTable ? 'View as chart' : 'View as table'}
        </button>
      </div>
      {asTable ? (
        <div className="overflow-y-auto" style={{ maxHeight: height }}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stroke text-left text-xs uppercase tracking-wide text-body">
                <th className="py-2 font-semibold">{categoryLabel}</th>
                <th className="py-2 text-right font-semibold">{seriesName}</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c, i) => (
                <tr key={c + i} className="border-b border-stroke last:border-0">
                  <td className="py-1.5 text-black">{c}</td>
                  <td className="py-1.5 text-right tabular-nums text-black">{format(values[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ReactApexChart type={type} height={height} options={options} series={[{ name: seriesName, data: values }]} />
      )}
    </div>
  );
};

export default SimpleChart;

import type { IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";

export interface BandPoint {
  time: Time;
  a: number;
  b: number;
}

/**
 * Fills the area between two lines (the Ichimoku cloud, the Bollinger channel). Lightweight Charts has no
 * built-in fill between series, so this draws it as a series primitive behind the candles.
 * `above` is used where `a >= b`, `below` where the lines have crossed.
 */
export class BandFill implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private readonly view: IPrimitivePaneView;

  constructor(
    private readonly points: BandPoint[],
    private readonly above: string,
    private readonly below: string,
  ) {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const { chart, series } = this;
        if (!chart || !series) return;
        const scale = chart.timeScale();
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          let prev: { x: number; a: number; b: number; up: boolean } | null = null;
          for (const p of this.points) {
            const x = scale.timeToCoordinate(p.time);
            const a = series.priceToCoordinate(p.a);
            const b = series.priceToCoordinate(p.b);
            if (x === null || a === null || b === null) {
              prev = null;
              continue;
            }
            const current = { x, a, b, up: p.a >= p.b };
            if (prev && current.x >= 0 && prev.x <= mediaSize.width) {
              context.beginPath();
              context.moveTo(prev.x, prev.a);
              context.lineTo(current.x, current.a);
              context.lineTo(current.x, current.b);
              context.lineTo(prev.x, prev.b);
              context.closePath();
              context.fillStyle = prev.up ? this.above : this.below;
              context.fill();
            }
            prev = current;
          }
        });
      },
    };
    this.view = { zOrder: () => "bottom", renderer: () => renderer };
  }

  attached({ chart, series }: SeriesAttachedParameter<Time>) {
    this.chart = chart as IChartApi;
    this.series = series;
  }

  detached() {
    this.chart = null;
    this.series = null;
  }

  paneViews() {
    return [this.view];
  }
}

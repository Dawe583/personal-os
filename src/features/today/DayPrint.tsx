import { useId } from "react";

/** A small, locally drawn print. Its sky follows the same clock as the greeting. */
export function DayPrint({ night }: { night: boolean }) {
  const id = useId();
  const link = (part: string) => `url(#${id}-${part})`;
  return (
    <svg aria-hidden focusable="false" className="day-print" viewBox="0 0 360 224" preserveAspectRatio="xMaxYMax meet" fill="none">
      <defs>
        <pattern id={`${id}-engraving`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <path d="M.5 0v4" stroke="currentColor" strokeWidth=".8" />
        </pattern>
        <pattern id={`${id}-water`} width="65" height="9" patternUnits="userSpaceOnUse">
          <path d="M3 1h33m-8 4h26m5-4h5M8 7h8" stroke="currentColor" strokeWidth=".75" />
        </pattern>
        <linearGradient id={`${id}-fade`}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".38" stopColor="white" />
        </linearGradient>
        <mask id={`${id}-page`}><path fill={link("fade")} d="M0 0h360v224H0z" /></mask>
        <path id={`${id}-fir`} d="M0 0l-2 8 1.4-.9-3.1 6.7 2-.8-3.8 7 2.8-1-4.1 8 3.1-1-5 8.5 4-1.6-5.8 9 9.3-2.7V47h2v-7.8l9.1 2.8L5 33l3.8 1.5-5-8.5 3.2 1-4.4-8 3.2 1-4-7 2 .8-3.2-6.7L2 8z" />
      </defs>
      <g mask={link("page")}>
        <g className="print-sky">
          {night ? (
            <path fill="currentColor" d="M230 30a29 29 0 1 0 29 41 34 34 0 0 1-29-41Z" />
          ) : (
            <><circle cx="224" cy="72" r="37" fill="currentColor" />
              <path d="M224 25v-6m25 14 4-6m13 24 7-3m-74-15-4-6m-13 24-7-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></>
          )}
        </g>
        <g stroke="currentColor" strokeLinecap="round" opacity=".6">
          <path d="M24 89h69m-16-5h51m18-35h31m-6 4h13m64 20h60m-39-5h73m-26 9h43M65 70h85M123 75h62" strokeWidth=".8" />
          <path d="M137 37q6-2 11 4 3-7 10-7m-46 18q4-1 7 3 2-5 7-5m29 15q4-1 7 3 2-5 7-5" strokeWidth="1.5" />
        </g>
        <path d="m0 140 64-35 22 4 34-18 25 7 18-9 12 3 19-9 9 5 17 10 15-3 20 9 33-15 17 5 23-11 32-1v92H0z" className="print-distance" />
        <path d="m0 140 64-35 22 4 34-18 25 7 18-9 12 3 19-9 9 5 17 10 15-3 20 9 33-15 17 5 23-11 32-1" stroke="currentColor" opacity=".65" />
        <path d="m102 132 46-28 15-15-7 20 21-10 17-16-14 29 23-9 1-14 8 13 10 3 13-10 25 12 52-13 48-12v65H82z" fill={link("engraving")} opacity=".34" />
        <path d="M0 148c66-12 81-42 121-40 42 3 49 17 109 25l130 16v26H0Z" className="print-ridge" />
        <path d="M0 148c66-12 81-42 121-40 42 3 49 17 109 25l130 16v26H0Z" fill={link("engraving")} opacity=".37" />
        <path d="M360 96c-52 2-78 20-112 26-18 4-63 7-90 24l202 15Z" className="print-bank" />
        <path d="M360 96c-52 2-78 20-112 26-18 4-63 7-90 24" stroke="currentColor" opacity=".36" />
        <path d="M0 140h360v84H0z" className="print-water" />
        <path d="M0 140h360v84H0z" fill={link("water")} opacity=".42" />
        <path d="M182 143h61m-42 4h17m-4 6h25m-47 4h20m-2 6h23m-37 5h31m-14 6h42m-54 4h19m4 8h20m-52 4h26" stroke="currentColor" className="print-sky" strokeLinecap="round" />
        <path d="M0 129c84-10 97 12 182 26l-49 5-49 31L0 199z" className="print-bank" />
        <path d="M360 120c-37 8-61 20-70 31-4 6 13 10-25 16l95 7z" className="print-ridge" />
        <g className="print-trees">
          {[[74,99,.9],[91,112,.7],[106,117,.62],[114,126,.36],[127,123,.54],[140,135,.33],
            [273,132,.83],[282,123,1.14],[297,120,1.21],[310,91,1.75],[321,105,1.45],[340,72,2.2],[355,99,1.42]].map(([x, y, s]) => (
            <use key={x} href={`#${id}-fir`} transform={`translate(${x} ${y}) scale(${s})`} />
          ))}
          <path d="M360 159c-36-2-55 0-91 15-29 12-36 25-111 31l-95 19h297z" />
        </g>
        <path d="M241 201q55-23 119-29m-92 35q35-19 92-21m-67 24q32-12 67-11m-198 12q38-3 78-14" stroke="currentColor" opacity=".45" />
      </g>
    </svg>
  );
}

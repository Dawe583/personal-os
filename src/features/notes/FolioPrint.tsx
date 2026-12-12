import { useId } from "react";

/** A locally drawn linen sketchbook, loose leaf and brass pencil; no remote assets. */
export function FolioPrint() {
  const id = useId();
  const paint = (key: string) => `url(#${id}-${key})`;
  return (
    <svg aria-hidden focusable="false" className="folio-print" viewBox="0 0 324 286" fill="none">
      <defs>
        <linearGradient id={`${id}-linen`} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#518178" /><stop offset=".55" stopColor="#35675d" /><stop offset="1" stopColor="#254b47" />
        </linearGradient>
        <linearGradient id={`${id}-brass`}>
          <stop stopColor="#a5682d" /><stop offset=".27" stopColor="#e4b46c" /><stop offset=".48" stopColor="#ffe4a8" />
          <stop offset=".7" stopColor="#ca8c42" /><stop offset="1" stopColor="#96572c" />
        </linearGradient>
        <pattern id={`${id}-cloth`} width="3" height="3" patternUnits="userSpaceOnUse">
          <path d="M.5 0v3M0 1.5h3" stroke="#fdedcc" strokeWidth=".35" opacity=".34" />
          <path d="M2 0v3" stroke="#102c26" strokeWidth=".5" opacity=".45" />
        </pattern>
        <pattern id={`${id}-lines`} width="4" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 .5h4" stroke="#86744e" opacity=".3" strokeWidth=".8" />
        </pattern>
      </defs>
      <g transform="rotate(13 174 145)">
        <rect x="95" y="46" width="158" height="211" rx="3" fill="#0c1e19" opacity=".3" />
        <path d="M96 40h139l18 18v193H96z" fill="#e1ceb0" />
        <path d="M235 40v18h18" fill="#ba9970" />
        <path d="M107 74h134v162H107z" fill={paint("lines")} />
        <path d="M223 68v170" stroke="#ac5848" strokeWidth=".8" opacity=".36" />
      </g>
      <g transform="rotate(-11 141 140)">
        <rect x="50" y="38" width="176" height="224" rx="10" fill="#0b1c1a" opacity=".4" />
        <rect x="51" y="32" width="175" height="222" rx="9" fill="#173931" stroke="#82a392" strokeWidth=".75" />
        <rect x="54" y="35" width="170" height="214" rx="7" fill="#e4cfaa" />
        <path d="M62 243h153q7 0 7-6M62 246h153q7 0 7-6" stroke="#ac8a5e" strokeWidth=".7" />
        <path d="M169 243h15v33l-7.5-6-7.5 6z" fill="#b95939" />
        <path d="M172 245v24m9-24v24" stroke="#e9a47e" strokeWidth=".7" />
        <rect x="49" y="23" width="177" height="217" rx="9" fill={paint("linen")} stroke="#86ab9e" strokeWidth="1.1" />
        <rect x="49" y="23" width="177" height="217" rx="9" fill={paint("cloth")} />
        <path d="M63 24v215m4-215v215" stroke="#0f312b" opacity=".55" />
        <path d="M65 24v215" stroke="#89a995" opacity=".65" />
        <rect x="78" y="35" width="134" height="192" rx="3" stroke="#efd6a4" strokeWidth=".9" opacity=".8" />
        <path d="M82 56V39h17m92 0h17v17m0 151v16h-17m-92 0H82v-16" stroke="#f3d9a7" strokeWidth=".85" />
        <g transform="translate(145 122)" stroke="#f5da9f" strokeWidth="1.15">
          <circle r="34" opacity=".5" /><circle r="29" strokeDasharray=".75 4.3" />
          <path d="M-21 17q22-4 36-39M-12 15q-4-10-15-9 4 9 15 9Zm9-7Q-5-6-19-9-17 4-3 8ZM6-3Q9-19 1-24-5-12 6-3ZM9-8q14-3 17-17Q13-21 9-8ZM2 3Q13-4 24 0 11 8 2 3ZM-8 12q14-1 18 10-13 0-18-10Z" />
          <path d="M-23 51h46m-37 5h28m-2-111h6m-3-3v6" strokeLinecap="round" />
        </g>
        <path d="M195 24v215" stroke="#193a34" strokeWidth="8" opacity=".7" />
        <path d="M194 24v215" stroke="#4e7a6d" strokeWidth="4" />
      </g>
      <g transform="rotate(21 263 158)">
        <rect x="258" y="43" width="14" height="196" rx="6" fill="#162621" opacity=".25" />
        <rect x="255" y="40" width="13" height="183" rx="5" fill={paint("brass")} />
        <path d="M255 222h13l-6.5 25z" fill="#dbc59d" />
        <path d="M259.5 239h4l-2 8z" fill="#152021" />
        <path d="M255 57h13m-13 4h13m-13 9h13" stroke="#704622" strokeWidth="1.3" />
        <path d="M258 75v141" stroke="#ffdf91" strokeWidth="1.2" opacity=".8" />
        <path d="M265 75v141" stroke="#7b491e" opacity=".8" />
      </g>
    </svg>
  );
}

import { useEffect, useRef } from 'react'
import { measure, type State } from './model'

function Tree({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#895844" d="M-12 0l9-137h7L12 0z" />
      <path
        fill="#328361"
        d="M-65-87Q-114-111-82-157Q-95-207-51-216Q-27-281 31-241Q67-240 67-198Q105-183 85-147Q114-77 36-82Q23-53-26-79Z"
      />
      <path
        fill="#57a856"
        d="M-79-124Q-99-135-82-157Q-95-207-51-216Q-27-281 31-241Q67-240 67-198Q110-173 72-138Q37-117 18-137Q-2-94-40-121Q-62-104-79-124"
      />
      <path
        fill="#8ec754"
        d="M-84-171Q-86-209-51-216Q-27-281 31-241Q60-242 62-207Q47-187 14-203Q-5-159-39-181Q-56-151-84-171"
      />
      <path
        d="M0-30V-169M1-102l-48-41M3-78l51-60M0-127l30-40M-20-121l-4-33"
        stroke="#835644"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <path
        fill="#b7db61"
        d="M-41-222q7-19 30-19-6 20-30 19m-31 32q3-16 20-15-7 17-20 15M4-218q5-14 22-11-10 14-22 11"
      />
    </g>
  )
}
function Fan({ x, on }: { x: number; on: boolean }) {
  const rotor = useRef<SVGGElement>(null)
  useEffect(() => {
    const blades = rotor.current
    if (!on || !blades) return
    // Animate the SVG itself so a running fan remains visible with decorative effects disabled.
    let frame: number
    function rotate(now: number) {
      const angle = ((now / 920) * 360 + x) % 360
      blades?.setAttribute('transform', `rotate(${angle})`)
      frame = requestAnimationFrame(rotate)
    }
    frame = requestAnimationFrame(rotate)
    return () => cancelAnimationFrame(frame)
  }, [on, x])
  return (
    <g transform={`translate(${x} 266)`} fill="#5c4238">
      <path d="M-4-26h8v25h-8zM-11-25h22v6h-22z" />
      <g transform="scale(1 .38)">
        <g ref={rotor} data-fan={on ? 'running' : 'stopped'}>
          {[0, 120, 240].map((a) => (
            <g key={a} transform={`rotate(${a})`}>
              <path d="M4-4L44-11Q58-10 53 6L11 8Z" fill="#874528" stroke="#482816" strokeWidth="2.5" />
              <path d="M41-10L48-10L49 6L42 6Z" fill="#f6b657" />
            </g>
          ))}
        </g>
      </g>
      <rect x="-11" y="-5" width="22" height="12" rx="6" />
      <path d="M-7 5h14v4H-7z" fill="#e4a759" />
    </g>
  )
}
function Plant({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#277657" d="M-2-17Q-32-37-24-52Q-6-48 0-22Q3-49 25-53Q26-30-2-17" />
      <path
        fill="#75aa43"
        d="M0-15Q-15-59 2-71Q14-55 0-15M-1-16Q-27-16-28-32Q-11-35-1-16M1-15Q12-38 28-29Q21-14 1-15"
      />
      <path fill="#b45232" d="M-16-21h32L12 0h-24Z" />
      <rect x="-18" y="-24" width="36" height="6" fill="#ef8251" rx="2" />
    </g>
  )
}
function Interior({ on, fanMotion }: Pick<State, 'on'> & { fanMotion: boolean }) {
  return (
    <>
      <path fill="url(#wall)" d="M177 239h547v157H177z" />
      <path fill="#b67c51" d="M177 382h547v15H177z" />
      <path fill="#eab275" d="M177 381h547v9H177z" />
      {[230, 330, 405, 548, 630, 690].map((x) => (
        <path key={x} stroke="#b77c58" d={`M${x} 381l${(x - 450) / 16} 9`} />
      ))}
      {[298, 537].map((x) => (
        <g key={x} transform={`translate(${x} 283)`}>
          <rect x="-4" y="-4" width="75" height="62" fill="#b67c52" />
          <path d="M0 0h67v54H0z" fill="var(--window)" />
          <path d="M0 30h67M34 0v54" stroke="#fffaec" strokeWidth="4" />
          <path d="M-8 54h83v5H-8z" fill="#875839" />
        </g>
      ))}
      <path fill="#b0673d" d="M249 346h124v43H249z" />
      {[254, 294, 334].map((x) => (
        <g key={x}>
          <rect x={x} y="350" width="36" height="36" rx="2" fill="#de9b62" />
          <path stroke="#915634" strokeWidth="3" d={`M${x + 11} 357h14`} />
        </g>
      ))}
      <path stroke="#69453b" strokeWidth="7" d="M247 345h126" />
      <path fill="#bb7749" d="M250 265h39v42h-39z" />
      <path fill="#e9a669" d="M253 268h33v35h-33z" />
      <circle cx="280" cy="297" r="2.5" fill="#784a39" />
      <Plant x={277} y={342} scale={0.46} />
      <path d="M313 340v-10q0-10 10-6v4" stroke="#778087" fill="none" strokeWidth="3" />
      <rect x="194" y="279" width="56" height="111" rx="6" fill="#628193" />
      <rect x="194" y="279" width="51" height="108" rx="5" fill="url(#fridge)" />
      <path d="M194 316h55m-11-19v12m0 15v22" stroke="#516071" strokeWidth="3" strokeLinecap="round" />
      <circle cx="205" cy="289" r="3" fill={on.fridge ? '#0bbd85' : '#8998a0'} />
      <path d="M209 299l11-3 3 11-11 2z" fill="#ffbe49" />
      <path d="M376 240v154M618 240v154" stroke="#91543d" strokeWidth="10" />
      <path d="M378 240v151M620 240v151" stroke="#dea06c" strokeWidth="5" />
      <rect x="394" y="293" width="81" height="54" rx="4" fill="#293346" />
      {on.tv && (
        <g>
          <path fill="#53b9e0" d="M398 297h73v46h-73z" />
          <circle fill="#fff4a9" cx="452" cy="309" r="7" />
          <path fill="#4877ac" d="M398 335l20-23 17 18 9-7 27 14v6h-73Z" />
          <path fill="#215877" d="M398 321l40 18 33-10v14h-73Z" />
        </g>
      )}
      <path stroke="#333341" strokeWidth="4" d="M434 347v8m-14 0h28" />
      <path fill="#885036" d="M389 357h94v28h-94zM393 385h6v5h-6zm77 0h6v5h-6z" />
      <path fill="#d99052" d="M386 356h99v5h-99zm7 9h37v16h-37zm42 0h42v16h-42z" />
      <path stroke="#644838" strokeWidth="3" d="M405 371h12m33 0h12" />
      <rect x="498" y="330" width="99" height="48" rx="12" fill="#b84b28" />
      <rect x="500" y="331" width="46" height="34" rx="9" fill="#f87b40" />
      <rect x="548" y="331" width="47" height="34" rx="9" fill="#f87b40" />
      <rect x="489" y="350" width="117" height="36" rx="7" fill="#dc5d32" />
      <path d="M496 385h8v6h-8zm93 0h8v6h-8z" fill="#653e2d" />
      <rect x="505" y="359" width="85" height="13" fill="#ff9856" rx="5" />
      <rect x="508" y="341" width="20" height="20" fill="#ffdc78" rx="4" transform="rotate(-16 518 351)" />
      <rect x="565" y="341" width="20" height="20" fill="#ffeabc" rx="4" transform="rotate(13 575 351)" />
      <rect x="638" y="260" width="68" height="25" fill="#949fa1" rx="5" />
      <rect x="638" y="260" width="68" height="21" fill="#fff" rx="4" />
      <path stroke="#53616a" strokeWidth="3" d="M644 279h56" />
      {on.ac && (
        <path
          d="M654 287q0 13-8 19m27-19v21m18-21q0 13 8 19"
          fill="none"
          stroke="#3bade0"
          strokeWidth="3"
          strokeDasharray="6 3"
          className="air"
        />
      )}
      <path d="M646 345l48 44m-2-44-47 44" strokeWidth="5" stroke="#57636c" />
      <rect x="634" y="339" width="77" height="9" rx="4" fill="#3197a2" />
      <path d="M663 335l-3-11h11l6 11" stroke="#355b85" strokeWidth="5" fill="none" />
      <path d="M647 339q7-13 31-9l2 9Z" fill={on.iron ? '#ef6240' : '#629ddd'} />
      {on.iron && <path d="M653 326q-6-5 0-12m14 4q-5-7 0-11" stroke="#fff" strokeWidth="3" fill="none" />}
      <Fan x={315} on={on.fan && fanMotion} />
      <Fan x={524} on={on.fan && fanMotion} />
      {[221, 431, 588].map((x) => (
        <g key={x} transform={`translate(${x} 265)`}>
          <path d="M0-25V0" stroke="#645044" strokeWidth="2" />
          {on.lights && <path d="M-12 3h24L42 86h-84Z" fill="url(#beam)" />}
          <circle cy="4" r="7" fill={on.lights ? '#fffbad' : '#bec2c1'} />
          <path d="M-13 4Q0-20 13 4Z" fill="#334050" />
        </g>
      ))}
    </>
  )
}

function Wire({ path, active, color }: { path: string; active: boolean; color: string }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} stroke="#142c42" opacity={active ? 0.85 : 0.42} strokeWidth="7" />
      <path d={path} stroke={color} strokeWidth="3.5" opacity={active ? 1 : 0.3} />
      {active && <path className="flow" d={path} stroke="#fff" strokeWidth="3" strokeDasharray="5 16" />}
    </g>
  )
}

export default function Scene({ state: s, fanMotion }: { state: State; fanMotion: boolean }) {
  const { hour, daylight, source, powered, direct, charge, discharge, grid, soc } = measure(s)
  const day = daylight > 0
  const dusk = Math.max(0, 1 - Math.abs(Math.abs(hour - 12) - 6) / 1.6)
  const clouds = { Sunny: 0, Hazy: 0.2, Cloudy: 0.47 }[s.sky]
  const brightness = 0.35 + 0.65 * Math.min(1, daylight * 2.8) - clouds * daylight * 0.55
  const phase = ((hour + 18) % 12) / 12
  const sunX = 478 + 375 * Math.cos(phase * Math.PI)
  const sunY = 222 - 158 * (day ? daylight : Math.sin(phase * Math.PI))
  return (
    <svg
      className="scene"
      viewBox="0 0 900 465"
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label={`${day ? 'Day' : 'Night'} at home. ${source} power. Appliances on: ${
        Object.keys(powered)
          .filter((key) => powered[key as keyof typeof powered])
          .join(', ') || 'none'
      }`}
    >
      <defs>
        {[
          ['blue', '#83cef9', '#f0fcfd'],
          ['night', '#10193e', '#5263a2'],
          ['sunset', '#a78bc3', '#ffb069'],
          ['wall', '#e1ae77', '#ffedc9'],
          ['fridge', '#f7ffff', '#abc5cf'],
          ['roof', '#57738a', '#283956'],
          ['pv', '#1a477d', '#326bbc'],
          ['grass', '#a9d363', '#68b454'],
        ].map(([id, a, b]) => (
          <linearGradient id={id} key={id} x2="0" y2="1">
            <stop stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
        <linearGradient id="beam" x2="0" y2="1">
          <stop stopColor="#fff8a6" stopOpacity=".7" />
          <stop offset="1" stopColor="#ffe689" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#fff599" />
          <stop offset="1" stopColor="#fffcbd" stopOpacity="0" />
        </radialGradient>
        <pattern id="cells" width="36" height="20" patternUnits="userSpaceOnUse">
          <rect width="36" height="20" fill="none" stroke="#8ec9f4" strokeWidth="1.4" rx="2" />
          <path stroke="#b9e3ff" opacity=".26" d="M9 0v20m9 0v20m9 0v20" />
        </pattern>
        <g id="cloud" fill="white">
          <path d="M0 0Q-2-18 22-18Q26-54 61-45Q80-42 84-21Q114-31 121-9Q141-11 144 0Z" />
        </g>
        <path id="bush" d="M0 0Q-3-38 26-31Q42-72 70-38Q96-48 97-23Q118-32 124 0Z" />
      </defs>
      <path fill={day ? 'url(#blue)' : 'url(#night)'} d="M0 0h900v465H0z" />
      <path fill="url(#sunset)" opacity={dusk} d="M0 0h900v320H0z" />
      {!day &&
        Array.from({ length: 58 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 343) % 896}
            cy={(i * i * 23) % 245}
            r={i % 3 === 0 ? 1.8 : 1}
            fill="white"
            opacity=".81"
          />
        ))}
      <g transform={`translate(${sunX} ${sunY})`}>
        <circle r="91" fill="url(#halo)" opacity={day ? 0.85 : 0.24} />
        {day ? (
          <>
            <circle r="37" fill="#fff5b1" />
            <circle r="33" fill="#ffcb36" />
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                d="M0 46v9"
                transform={`rotate(${30 * i})`}
                stroke="#fff8ca"
                strokeWidth="5"
                strokeLinecap="round"
              />
            ))}
          </>
        ) : (
          <path d="M12-34A35 35 0 1 0 35 12A30 30 0 0 1 12-34" fill="#fffacd" />
        )}
      </g>
      <g opacity={day ? 0.79 : 0.14}>
        <use href="#cloud" transform="translate(-48 185) scale(1.6)" />
        <use href="#cloud" transform="translate(219 98) scale(.74)" />
        <use href="#cloud" transform="translate(424 129) scale(.43)" />
        <use href="#cloud" transform="translate(760 142) scale(1.32)" />
        <use href="#cloud" transform="translate(601 173) scale(.77)" />
        {clouds > 0 && (
          <>
            <use href="#cloud" transform="translate(300 83) scale(1.5)" />
            <use href="#cloud" transform={`translate(${sunX - 110} ${sunY + 22}) scale(1.6)`} />
          </>
        )}
      </g>
      <path fill="#9aaebc" opacity={clouds} d="M0 0h900v320H0z" />
      {day && (
        <path
          d="M331 63q8-2 13 6 3-9 12-10m10 29q7-1 10 5 3-7 10-8m-5-41q5 0 8 4 3-5 8-6"
          stroke="#47758b"
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />
      )}
      <g style={{ filter: `brightness(${brightness})` }}>
        <path fill="#8ec6cc" d="M0 274Q92 174 220 251T535 268Q800 122 900 231V400H0Z" />
        <path fill="#75b9a3" d="M0 247Q187 224 280 286T636 285Q809 203 900 252V405H0Z" />
        <path fill="#a7d86d" d="M0 300Q200 246 392 292T900 263V396H0Z" />
        <path fill="url(#grass)" d="M0 339Q474 286 900 332V465H0Z" />
        <g fill="none" stroke="#50667a" strokeLinejoin="round">
          <path
            d="M786 183Q898 247 970 176M771 215Q882 293 965 207M840 215Q917 269 990 207M786 183Q690 244 582 182M771 215Q703 261 630 235"
            strokeWidth="2"
          />
          <path
            d="M765 356L801 151H810L846 356M775 182l29-20 31 20Zm-12 31 41-19 44 19ZM769 343h73l-60-61h48l-39-52h29l-25-34h21L790 230l40 52-61 61m4-25h63m-49-62h38"
            strokeWidth="3.5"
          />
          <path d="M776 183v10m59-10v10m-71 20v11m83-11v11" strokeWidth="6" />
        </g>
        {[0, 89, 679, 781, 845].map((x, i) => (
          <use key={x} href="#bush" x={x} y={345 + (i % 2) * 8} fill={i % 2 ? '#478e58' : '#65a951'} />
        ))}
        <g fill="#f7dfad" stroke="#c39862" strokeWidth="2">
          <path d="M0 346h900v10H0zm0 25h900v9H0z" />
          {Array.from({ length: 33 }, (_, i) => (
            <path key={i} transform={`translate(${28 * i} 329)`} d="M0 60V9l9-9 9 9v51z" />
          ))}
        </g>
        <ellipse cx="446" cy="410" rx="387" ry="30" fill="#458445" opacity=".6" />
        <Tree x={83} y={395} scale={0.93} />
        <Tree x={880} y={396} scale={0.75} />
        <path fill="#a46147" d="M247 122h41v74h-41z" />
        <path fill="#7c4137" d="M273 122h15v74h-15z" />
        <path fill="#824736" d="M241 116h53v12h-53z" />
        <path fill="#f1b778" d="M166 219h568v185H166z" />
        <path fill="#87452d" d="M177 231h547v168H177z" />
        <path fill="#fff1d7" d="M150 226h600v17H150z" />
        <path fill="#452e29" d="M133 222h634v11H133z" />
        <path fill="url(#roof)" d="M136 222l90-77h448l90 77Z" />
        {Array.from({ length: 6 }, (_, i) => (
          <path
            key={i}
            d={`M${214 - i * 13.6} ${155 + i * 12}h${472 + i * 27.2}`}
            stroke="#263f54"
            opacity=".65"
            strokeWidth="3"
          />
        ))}
        <path
          fill="none"
          stroke="#2d4056"
          strokeWidth="8"
          strokeLinejoin="round"
          d="M134 226l92-81h448l92 81M226 145l51 80m397-80-51 80"
        />
        <g transform="translate(270 154) scale(1 .75)">
          <rect y="6" width="360" height="82" fill="#17273a" stroke="#263a51" strokeWidth="6" />
          <rect width="360" height="80" fill="url(#pv)" />
          <path fill="#a1dbff" opacity=".25" d="M0 0h93L33 80H0zM125 0h31L96 80H65zm120 0h66l-60 80h-66z" />
          <rect width="360" height="80" fill="url(#cells)" stroke="#dfecf3" strokeWidth="4" />
          <path d="M72 0v80m72 0V0m72 0v80m72 0V0M0 40h360" stroke="#c5d8e8" strokeWidth="3" />
        </g>
        <path fill="#786458" d="M149 398h602v16H149z" />
        <path fill="#e1ccaf" d="M149 395h602v9H149z" />
        <path fill="#ecd6ab" d="M358 415h178l28 50H287Z" />
        <path stroke="#b69976" d="M335 432h211m-239 19h249M468 415l10 17m-95 0-12 19m131 0 9 14" />
        <path fill="#a48c73" d="M346 406h200v16H346z" />
        <path fill="#f3dec0" d="M346 406h200v8H346z" />

        <Plant x={766} y={409} scale={1.2} />
        <use href="#bush" y="425" fill="#30814f" />
        <use href="#bush" x="787" y="425" fill="#328052" />
        <use href="#bush" x="-41" y="446" fill="#77b834" />
        <use href="#bush" x="836" y="446" fill="#76ac3e" />
        {Array.from({ length: 36 }, (_, i) => {
          const x = (i * 137) % 900
          return (
            Math.abs(x - 426) > 164 && (
              <g key={i} transform={`translate(${x} ${420 + ((i * i) % 46)})`}>
                <path d="M-6-4L0 0l5-7" stroke="#458d3f" strokeWidth="2.5" fill="none" />
                {i % 3 !== 0 && <circle cy="-6" r="3.6" fill={i % 2 ? '#ffe055' : '#fff5cd'} />}
              </g>
            )
          )
        })}
      </g>
      <g>
        <Wire active={!!(direct || charge)} color="#ffbb22" path="M270 185H209Q171 185 171 226V400" />
        <Wire active={!!grid} color="#b698ff" path="M807 247V389Q807 400 795 400H450" />
        <Wire
          active={!!(charge || discharge)}
          color="#22dba5"
          path={discharge ? 'M132 380H149V400H171' : 'M171 400H149V380H132'}
        />
        <Wire active={!!(direct || discharge)} color="#26dda5" path="M171 400H450" />
        <circle cx="171" cy="400" r="6" fill="#283747" stroke="white" strokeWidth="2" />
        <g transform="translate(87 335)">
          <rect y="4" width="51" height="71" rx="6" fill="#334559" />
          <rect width="48" height="70" rx="6" fill="#f9faf9" stroke="#485666" strokeWidth="2" />
          <rect x="8" y="10" width="32" height="18" rx="3" fill="#203448" />
          <rect
            x="11"
            y="13"
            width={soc * 0.26}
            height="12"
            rx="1"
            fill={s.battery ? '#30e997' : '#8e99a4'}
          />
          <path fill="#007859" d="M27 34L13 52H22L19 63L34 44H25Z" />
        </g>
        <circle
          cx="807"
          cy="247"
          r="7"
          fill={s.grid ? '#9873fc' : '#e2443d'}
          stroke="white"
          strokeWidth="2"
        />
      </g>
      <g
        style={
          {
            filter: `brightness(${powered.lights ? 1 : brightness * 0.94})`,
            '--window': day ? '#acdef3' : '#23396b',
          } as React.CSSProperties
        }
      >
        <Interior on={powered} fanMotion={fanMotion} />
      </g>
      <g transform="translate(450 400)">
        <circle
          r="15"
          fill={grid ? '#7354c7' : direct || discharge ? '#008b6d' : '#44556b'}
          stroke="white"
          strokeWidth="2"
        />
        <path fill="white" d="M3-11L-7 2H0L-3 11L8-3H1Z" />
      </g>
    </svg>
  )
}

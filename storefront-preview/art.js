// Minh họa SVG tự vẽ. Mỗi hình dùng bộ ID riêng để hiển thị đồng thời ở lưới và giỏ.
let serial = 0;
export const example={name:'Khách mẫu Mây',phone:'0900000000',address:'Nhà số 1, phố Minh Họa, phường Mây',note:''};

const daisy = `<path fill="#fffef3" stroke="none" d="M0-4C-8-14 7-16 3-5C10-15 17 0 5 0C18 4 7 15 3 4C6 16-7 16-3 5C-9 15-18 4-5 1C-17 2-14-11-4-4Z"/>
  <circle r="3.6" fill="#e6972f" stroke="none"/>`;
const bear = `<g stroke="#92553d" stroke-width="2.8" fill="#c98053">
  <circle r="12" cx="-21" cy="-16"/><circle r="12" cx="21" cy="-16"/>
  <path fill="#f1c399" d="M-27-16q7-10 11 2m31-2q7-10 11 2"/>
  <path d="M-32 3C-32-32 32-32 32 3C32 33-32 33-32 3Z"/>
  <ellipse cx="0" cy="9" rx="15" ry="11" fill="#ffdfbb" stroke="none"/>
  <path stroke="#542e23" stroke-width="4.7" d="M-13-2v2M13-2v2M-2 5h4"/>
  <path stroke="#542e23" stroke-width="2.5" fill="none" d="M0 6v3q-4 5-7 0m7 0q4 5 7 0"/>
  <path d="M-23 7h4m19 0m17 0h5" stroke="#f79d7b" stroke-width="5"/>
</g>`;
const duck = `<g fill="#ffda63" stroke="#9e6d22" stroke-width="1.5">
  <path d="M-14 1Q-31-9-22-21C-8-36 8-17 1-7Q11-5 22-10Q26 10 8 14Q-20 19-14 1Z"/>
  <path fill="#ff9548" d="M-24-13Q-40-11-21-6Z"/>
  <circle cx="-16" cy="-15" r="2" fill="#503622" stroke="none"/>
  <path d="M-3 1q4-4 14 0-4 9-12 6" fill="#f8b341" stroke="none"/>
</g>`;
const strawberry = `<path fill="#ed655a" d="M-8-3Q-8-8 0-6Q8-8 8-3Q9 4 0 10Q-9 4-8-3Z"/>
  <path fill="#63906d" d="M-1-9l3-2 1 4 5 1-6 1-3 4-1-4-6-1 6-1Z"/>
  <path d="M-3 0v1m4 3v1m3-6v1" stroke="#ffdfaa" stroke-width="1.5"/>`;

function outfit(id, code, edge, trim) {
  const pink = code === 'A01';
  const stripes = code === 'A02';
  const fabric = stripes ? `url(#print${id})` : `url(#color${id})`;
  const shirt = `M120 30Q151 39 181 30L214 42Q227 46 238 62L264 98 225 121 209 104
    Q208 159 214 195Q159 204 87 195Q94 152 94 104L77 120 37 99 64 58Q71 46 90 42Z`;
  const shorts = `M149 156Q211 171 263 158Q279 205 285 245L222 257 209 219 203 258 136 249Q139 190 149 156Z`;
  return `<g stroke="${edge}" stroke-width="1.6" fill="none">
    <g transform="translate(-18 3) rotate(-9 148 112) scale(.99)">
      <path d="${shirt}" fill="${fabric}"/>
      <path d="${shirt}" fill="url(#threads${id})"/>
      <path d="M118 30Q145 50 183 30Q169 81 126 53Z" fill="${trim}"/>
      <path d="M116 32Q122 62 153 62Q177 62 187 32L180 30Q152 74 122 30Z" fill="${trim}"/>
      <path d="M123 30Q147 40 180 30Q170 53 152 53Q131 53 123 30Z" fill="#fff8ec"/>
      <path d="M123 31Q152 38 181 31M94 104Q110 73 88 44M209 104Q191 73 215 44M89 185Q159 193 212 185M43 90L82 111M219 113L258 90" opacity=".72"/>
      <path d="M74 117 39 97M228 117L260 97M95 192Q150 199 205 191" stroke="#fff4e7" stroke-dasharray="3 3"/>
      <path opacity=".26" fill="${edge}" stroke="none" d="M99 76Q106 104 92 165L94 104ZM202 79Q202 126 209 140L209 105Z M68 115L38 100 71 109Z"/>
      <path stroke="#fff" opacity=".58" stroke-width="3.5" d="M53 86Q68 56 85 50M102 49L112 44m-4 88-4 41"/>
      ${pink ? `<g transform="translate(151 112)">${bear}</g>` :
       `<path d="M148 80h50v45q-22 18-50 0Z" fill="${trim}"/>
        <path d="M152 86h42m-42 10v25q20 15 42 0V96" stroke="#fff" stroke-dasharray="2 3"/>
        <g transform="translate(173 109) scale(.58)">${stripes ? duck : daisy}</g>`}
      <path d="M88 174h13v9H88Z" fill="#fff3da" stroke="none"/>
    </g>
    <g transform="rotate(9 208 205)">
      <path d="${shorts}" fill="${stripes ? trim : `url(#color${id})`}"/>
      <path d="${shorts}" fill="url(#threads${id})"/>
      <path d="M146 171Q198 188 267 173M150 160Q202 175 264 162M139 238L205 246M219 246L282 234"/>
      <path d="M149 166Q201 179 263 168" stroke-width="8" opacity=".48" stroke-dasharray="1 5"/>
      <path d="M148 243L196 249M224 250L279 239" stroke="#fff" stroke-dasharray="3 4"/>
      <path d="M207 175Q172 156 193 181Q200 186 207 175Q239 160 221 181Q217 183 207 175L194 201M207 175L218 199" stroke="#985d45" stroke-width="5" opacity=".38"/>
      <path d="M207 174Q172 155 193 180Q200 185 207 174Q239 159 221 180Q217 182 207 174L194 200M207 174L218 198" stroke="#fff9ee" stroke-width="3.4"/>
      <path d="M145 202Q161 202 172 180M243 182Q250 200 271 204M209 219V203" opacity=".8"/>
      <path d="M145 211l-5 34" stroke="#fff" opacity=".5" stroke-width="3"/>
    </g>
  </g>`;
}

function hat(id) {
  const crown = 'M61 150C74 114 62 49 160 49Q241 49 258 149C262 205 56 205 61 150Z';
  const rings = Array.from({ length: 12 }, (_, i) =>
    `<ellipse cy="167" cx="159" rx="${137 - 4 * i}" ry="${67 - 3.2 * i}" />`).join('');
  const rows = Array.from({ length: 13 }, (_, i) => {
    const y = 58 + i * 7;
    const x = 73 - Math.sqrt(i) * 16;
    return `<path d="M${x + 44} ${y}q${116 - x} ${5 + i * 3} ${(116 - x)*2} -1"/>`;
  }).join('');
  return `<g transform="rotate(-10 160 155)" stroke="#b77d3f" stroke-width="1.5">
    <ellipse cx="159" cy="169" rx="138" ry="70" fill="url(#color${id})"/>
    <g opacity=".57" fill="none">${rings}</g>
    <g opacity=".82" fill="none" stroke="#fff0b9" stroke-width="2.5" stroke-dasharray="1 6">${rings}</g>
    <ellipse cx="159" cy="161" rx="99" ry="43" fill="#8e4f23" stroke="none" opacity=".26"/>
    <path d="${crown}" fill="url(#color${id})"/>
    <g opacity=".68" fill="none">${rows}</g>
    <g opacity=".84" fill="none" stroke="#fff1c0" stroke-width="4" stroke-dasharray="1.5 6">${rows}</g>
    <path d="${crown}" fill="url(#threads${id})"/>
    <path d="M66 128Q134 176 253 126L258 149Q223 194 105 173Q74 167 61 150Z" fill="#a86b47" stroke="#8a4b31"/>
    <path d="M69 135Q139 183 249 133" fill="none" stroke="#eab08b" stroke-width="1.5" stroke-dasharray="4 4"/>
    <g transform="translate(207 161) rotate(-12)" stroke="#8e4b31" fill="#b7734f">
      <path d="M-4 7Q-10 44-34 55L-18 52-8 64Q6 43 4 3Q5 47 38 56L32 43 48 41Q25 36 6 6"/>
      <path d="M0 5C-38 28-58 24-46 1Q-52-34-3-7Q49-43 44-6Q61 24 0 5Z"/>
      <path d="M-31-6-7 1-31 6M31-9 5-1 35 5" fill="#945538" stroke="none"/>
      <path d="M-7-7Q-1-12 6-7L8 7Q-1 10-8 6Z" fill="#c4825e"/>
    </g>
    <g transform="translate(207 159) scale(1.2)">${daisy}</g>
  </g>`;
}

function bib(id) {
  const cloth = `url(#color${id})`;
  const shape = 'M102 68H218Q209 132 240 135L253 242 173 246 160 209 147 246 67 242 80 135Q111 132 102 68Z';
  return `<g transform="rotate(-6 160 140)" fill="${cloth}" stroke="#3c699a" stroke-width="2">
    <path d="M93 77 89 26Q99 17 122 22L149 76Z"/>
    <path d="M227 77 231 26Q221 17 198 22L171 76Z"/>
    <path d="${shape}"/>
    <path d="${shape}" fill="url(#threads${id})"/>
    <path d="M89 26L99 84H124L115 21Q101 19 89 26ZM231 26 221 84H196L205 21Q219 19 231 26Z"/>
    <path fill="none" stroke="#efc481" stroke-dasharray="3 4" stroke-width="1.8" d="M95 32 102 76H117L111 25M225 32 218 76H203L209 25M127 75H193M110 88Q112 133 87 142M208 89Q208 134 233 142M91 148Q164 157 228 148M90 155Q163 166 230 156M82 192q30-2 35-29M237 191q-29-1-35-28"/>
    <path fill="none" d="M82 150Q157 161 239 150M153 156V211M167 159q12 32-12 34"/>
    <path fill="#679cd7" d="M125 91H195V133Q160 157 125 133Z"/>
    <path d="M130 96h60v34q-28 18-60 0Z" stroke="#ffdfa2" stroke-width="1.3" stroke-dasharray="3 3" fill="none"/>
    <g transform="translate(160 121) scale(.84)">${duck}</g>
    <path d="M63 227 151 231 149 254 62 250ZM169 231 257 227 258 250 171 254Z" fill="#9ec8ed"/>
    <path d="M68 245 145 248M174 248 252 245" stroke="#ffe7b3" stroke-dasharray="3 3"/>
    <g fill="#ffc65b" stroke="#a27540"><circle cx="111" cy="73" r="7"/><circle cx="208" cy="73" r="7"/>
      <circle cx="90" cy="143" r="4"/><circle cx="231" cy="143" r="4"/></g>
  </g>`;
}

function dress(id, edge, trim) {
  const silhouette = 'M125 35Q160 44 195 35Q220 39 233 55Q258 69 258 104L229 122 207 106Q233 167 269 232Q246 253 216 244Q199 260 161 248Q138 259 108 245Q83 257 51 232Q90 158 113 106L91 122 62 104Q61 62 90 53Q108 35 125 35Z';
  return `<g transform="rotate(6 160 144)" stroke="${edge}" stroke-width="1.65">
    <path d="${silhouette}" fill="url(#color${id})"/>
    <path d="${silhouette}" fill="url(#print${id})"/>
    <path d="${silhouette}" fill="url(#threads${id})"/>
    <path fill="${trim}" stroke="none" opacity=".48" d="M113 108Q118 160 83 234Q112 185 123 109ZM195 108Q215 205 234 232L205 105ZM155 118L146 244L163 238Z"/>
    <path d="M113 106Q123 63 93 53M207 106Q196 63 231 53M68 94L99 112M252 94L222 112M112 107Q159 119 208 107M108 117Q157 129 211 117" fill="none"/>
    <path fill="none" stroke-dasharray="3 4" d="M63 227Q93 243 108 234Q124 249 161 238Q192 248 216 233Q230 242 259 227"/>
    <path d="M123 34Q160 41 197 34Q207 54 182 66Q170 70 160 56Q144 76 125 56Q116 47 123 34Z" fill="#fffcf3"/>
    <path d="M125 35Q159 43 195 35Q185 57 159 53Q133 57 125 35Z" fill="${trim}"/>
    <path d="M159 109Q131 87 134 111Q125 133 159 116Q192 134 186 111Q190 91 159 109Z" fill="${trim}"/>
    <circle cx="160" cy="113" r="6" fill="#fffbeb"/>
    <circle cx="160" cy="76" r="3.2" fill="#fff"/>
    <circle cx="160" cy="89" r="3.2" fill="#fff"/>
  </g>`;
}

function bag(id) {
  return `<g transform="rotate(-8 160 144)" stroke="#975730" stroke-width="3">
    <path fill="none" stroke-width="16" d="M74 148Q61 29 155 29Q247 29 247 145"/>
    <path fill="none" stroke="#f1b774" stroke-width="9" d="M74 148Q61 29 155 29Q247 29 247 145"/>
    <path fill="none" stroke="#744122" stroke-width="2" stroke-dasharray="4 5" d="M74 148Q61 29 155 29Q247 29 247 145"/>
    <rect fill="#d67740" x="64" y="121" width="194" height="132" rx="38"/>
    <path d="M75 145 79 75Q82 57 128 104Q153 95 188 104Q238 52 243 77L250 145Z" fill="#dd844a"/>
    <path d="M89 88 111 109 91 124ZM231 88 209 109 229 124Z" fill="#fff1da"/>
    <path d="M64 139Q160 82 257 139L256 178Q165 251 67 178Z" fill="url(#color${id})"/>
    <path d="M64 143Q135 154 160 205Q185 154 257 143L256 179Q160 253 64 179Z" fill="#fff3d9"/>
    <path d="M106 162q8 11 15 0m78 0q8 11 15 0" stroke="#522c24" stroke-width="5" fill="none"/>
    <path d="M149 198Q157 189 172 198Q163 220 149 198Z" fill="#522c24"/>
    <path d="M79 207Q91 264 224 240Q237 237 242 206" fill="none" stroke="#ffd38f" stroke-width="2.5" stroke-dasharray="5 7"/>
  </g>`;
}

export function picture(code, color) {
  const id = ++serial;
  const palette = {
    A01: ['#ffd2cc', '#f79b9b', '#d27977', '#f38e91'],
    A02: ['#ffffff', '#fff5db', '#4978b7', '#73a8dc'],
    A03: ['#c4e6c0', '#72b49a', '#538e77', '#8bbca5'],
    N01: ['#ffdfa4', '#db9b56', '#bd7734'],
    Y01: ['#90bbe7', '#447cbc', '#3c6697'],
    V01: color === 'Hồng' ? ['#ffcecc','#f79d99','#cb6e6b','#e67d79']
      : ['#ffe58b', '#f6b539', '#d09733', '#efa932'],
    V02: ['#fff7e0', '#f3dbb4', '#c99263', '#ef9676'],
    T01: ['#fcb86f', '#db713a', '#a75a34']
  };
  const [a, b, edge, trim] = palette[code];
  const illustration = code === 'N01' ? hat(id) : code === 'Y01' ? bib(id)
    : code === 'T01' ? bag(id) : code.startsWith('V') ? dress(id, edge, trim) : outfit(id, code, edge, trim);
  const print = code === 'V02' ? strawberry : daisy;
  return `<svg class="art" aria-hidden="true" viewBox="0 0 320 280" stroke-linejoin="round" stroke-linecap="round">
    <defs>
      <linearGradient id="color${id}" x1="0" x2="95%" y1="0" y2="70%">
        <stop stop-color="${b}"/><stop offset=".35" stop-color="${a}"/>
        <stop offset=".65" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>
      </linearGradient>
      <pattern id="threads${id}" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M1 0v2M3 2v2" stroke="${edge}" opacity=".22"/>
        <path d="M2 1h1M0 3h1" stroke="#fff" opacity=".39"/>
      </pattern>
      <pattern id="print${id}" width="49" height="48" patternUnits="userSpaceOnUse">
        ${code === 'A02' ? `<rect width="49" height="48" fill="#fffdf0"/><path d="M0 0H49V11H0ZM0 24H49V35H0Z" fill="#81b6e9"/>` :
        `<g transform="translate(13 12) rotate(18) scale(.72)">${print}</g>
        <g transform="translate(37 36) rotate(-22) scale(.68)">${print}</g>`}
      </pattern>
    </defs>
    ${illustration}
  </svg>`;
}

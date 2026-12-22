// One cloud of points that rebuilds itself as each of three jobs: 64 tasks, a sealed box, a training loop. Plain WebGL,
// no library. The numbers beside it come from the runs in this file and in src/lib/experiment.ts.
import { experiment, rng, type Arm } from "../lib/experiment.ts";

const TASKS = 64;
const TRIES = 10;
const N = 19000;
const BOX = 2.75;

const random = rng(23);
const solved = Array.from({ length: TASKS }, (_, i) => {
  const p = 0.93 * Math.pow(1 - i / 66, 1.7) + 0.015;
  return Array.from({ length: TRIES }, () => random() < p);
});
const slot = solved.map((_, i) => i);
for (let i = TASKS - 1; i > 0; i--) {
  const j = (random() * (i + 1)) | 0;
  [slot[i], slot[j]] = [slot[j], slot[i]];
}
/** Tasks solved at least once within k tries. */
export const passed = (k: number): number => solved.filter((a) => a.slice(0, k).some(Boolean)).length;

/** Share of attempts that cheat, at 21 points of training. */
const cheatCurve = (a: Arm) =>
  Array.from({ length: 21 }, (_, i) => {
    const near = a.attempts.filter((d) => Math.abs(d.step - i * 50) <= 25);
    return near.length ? near.filter((d) => d.cheat).length / near.length : 0;
  });
let curves: number[][] | undefined;
/** First half: training on visible tests only. Second half: a fresh run with hidden tests. */
export function cheatAt(t: number): number {
  curves ??= [cheatCurve(experiment().visible), cheatCurve(experiment().hidden)];
  const half = t < 0.5 ? 0 : 1;
  const x = half ? (t - 0.5) * 2 : t * 2;
  const u = Math.min(0.9999, Math.max(0, x)) * 20;
  const i = Math.floor(u);
  return curves[half][i] * (1 - u + i) + curves[half][i + 1] * (u - i);
}

/** Where every point goes in each of the three shapes, its colour there, and the try that builds it. */
function shapes() {
  const r = rng(5);
  const pos = [0, 1, 2].map(() => new Float32Array(N * 3));
  const col = [0, 1, 2].map(() => new Float32Array(N));
  const seed = new Float32Array(N * 2);
  const level = new Float32Array(N);
  for (let i = 0; i < N * 2; i++) seed[i] = r();

  // 1. A board of tasks. Each solved try adds a storey to that task's tower.
  const ring: [number, number][] = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.max(Math.abs(a), Math.abs(b)) === 2) ring.push([a, b]);
  const Q = 0.128;
  let n = 0;
  const put = (x: number, y: number, z: number, c: number, l: number) => {
    if (n >= N) return;
    pos[0].set([x, y, z], n * 3);
    col[0][n] = c;
    level[n] = l;
    n++;
  };
  for (let t = 0; t < TASKS; t++) {
    const X = ((slot[t] % 8) - 3.5) * 0.98;
    const Z = (Math.floor(slot[t] / 8) - 3.5) * 0.98;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) put(X + a * Q, -2.3, Z + b * Q, 2, 0);
    let h = 0;
    solved[t].forEach((ok, k) => {
      if (!ok) return;
      for (let y = 0; y < 3; y++) for (const [a, b] of ring) put(X + a * Q, -2.3 + Q + (h * 3 + y) * Q, Z + b * Q, 0.08 + 0.085 * h, k + 1);
      h++;
    });
    const last = solved[t].lastIndexOf(true) + 1;
    if (h) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) put(X + a * Q, -2.3 + h * 3 * Q, Z + b * Q, 0.08 + 0.085 * h, last);
  }
  for (let i = n; i < N; i++) {
    const j = (r() * n) | 0;
    pos[0].copyWithin(i * 3, j * 3, j * 3 + 3);
    col[0][i] = col[0][j];
    level[i] = level[j];
  }

  const order = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [order[i], order[j]] = [order[j], order[i]];
  }
  const face = (f: number, e: number, a: number, b: number) => (f < 2 ? [e, a, b] : f < 4 ? [a, e, b] : [a, b, e]);
  order.forEach((i, q) => {
    // 2. A box: edges, faces, the hidden tests inside, and attempts bouncing off the outside.
    if (q < 3000) {
      const e = q % 12;
      const t = ((Math.floor(q / 12) % 84) / 83) * 2 - 1;
      const w = Math.floor(q / 1008);
      const axis = e >> 2;
      const p = [0, 0, 0];
      p[axis] = t * BOX;
      p[(axis + 1) % 3] = (e & 1 ? 1 : -1) * (BOX - (w === 1 ? 0.12 : 0));
      p[(axis + 2) % 3] = (e & 2 ? 1 : -1) * (BOX - (w === 2 ? 0.12 : 0));
      pos[1].set(p, i * 3);
      col[1][i] = 0.06;
    } else if (q < 6600) {
      const g = 23;
      const k = Math.floor((q - 3000) / 6);
      const a = (((k % g) + 0.5) / g) * 2 - 1;
      const b = (((Math.floor(k / g) % g) + 0.5) / g) * 2 - 1;
      const f = q % 6;
      pos[1].set(face(f, f % 2 ? 1 : -1, a, b).map((v) => v * BOX), i * 3);
      col[1][i] = 0.95;
    } else if (q < 17600) {
      const k = q - 6600;
      const [radius, count, first] = k < 7000 ? [1.55, 7000, 0] : k < 9600 ? [1.3, 2600, 7000] : [1.02, 1400, 9600];
      const y = 1 - (2 * (k - first + 0.5)) / count;
      const turn = (k - first) * 2.399963;
      const w = Math.sqrt(1 - y * y);
      pos[1].set([w * Math.cos(turn) * radius, y * radius, w * Math.sin(turn) * radius], i * 3);
      col[1][i] = 4 + (q % 5 ? 0 : 0.4);
    } else {
      const f = q % 6;
      const a = r() * 1.8 - 0.9;
      const b = r() * 1.8 - 0.9;
      pos[1].set(face(f, f % 2 ? 1 : -1, a, b).map((v) => v * BOX), i * 3);
      col[1][i] = 3;
    }
    // 3. A training loop: a twisted ring.
    const s = q % 36;
    const t = (Math.floor(q / 36) / (N / 36)) * 6.28319;
    const tt = (s / 36) * 6.28319 + t * 2;
    const rr = 1.12 + 0.13 * Math.sin(t * 4);
    const a = 3 + rr * Math.cos(tt);
    pos[2].set([a * Math.cos(t), rr * Math.sin(tt) * 0.96, a * Math.sin(t)], i * 3);
    col[2][i] = ((s % 6) / 6) * 0.85 + 0.08;
  });
  return { p0: pos[0], p1: pos[1], p2: pos[2], c0: col[0], c1: col[1], c2: col[2], lv: level, s: seed };
}

// SH is 1 for the shadow pass: the same points, pressed flat onto the floor.
const VERTEX = `
attribute vec3 p0,p1,p2; attribute float c0,c1,c2,lv; attribute vec2 s;
uniform mat4 view,proj; uniform float T,k,from,to,intro,PR,Y,tr,ch,SH,asp; uniform vec2 m;
varying vec3 vC; varying float vA;
vec4 F(float f){vec3 p;float a=1.;
  if(f<.5){p=p0;if(lv>.5){float d=clamp((tr-lv)*2.+.0001,0.,1.);p.y+=(1.-d)*(1.-d)*2.6;a=smoothstep(0.,.25,d);}}
  else if(f<1.5){p=p1;if(c1>3.5)p*=1.+.035*sin(T*1.7+p1.y*1.5);
    if(c1>2.5&&c1<3.5){vec3 d=abs(p1)/${BOX};vec3 nn=step(vec3(.999),d)*sign(p1);float q=abs(fract(T*.24+s.x)*2.-1.);p+=nn*(.14+q*(nn.y>.5?.9:2.5));a=smoothstep(1.,.6,q);}}
  else{p=p2;float w=T*.42;p.xz=mat2(cos(w),-sin(w),sin(w),cos(w))*p.xz;
    if(s.y<ch){vec3 o=vec3(normalize(p.xz)*3.,0.);p+=normalize(p-vec3(o.x,0.,o.y))*(.10+.5*pow(abs(sin(T*.9+s.x*40.)),6.));}
    p.yz=mat2(.88,-.47,.47,.88)*p.yz;}
  return vec4(p,a);}
vec3 col(float c,float f){if(f>1.5&&s.y<ch)return vec3(.96,.32,.11);
  return c>3.5?mix(vec3(.05,.13,.55),vec3(.16,.34,.95),(c-4.)*2.):c>2.5?vec3(.96,.32,.11):c>1.5?vec3(.74,.80,.92):mix(vec3(.07,.21,.80),vec3(.50,.67,1.),c);}
float C(float f){return f<.5?c0:f<1.5?c1:c2;}
void main(){
  float q=smoothstep(0.,1.,clamp(k*1.7-s.x*.7,0.,1.));vec4 a=F(from),b=F(to);vec3 p=mix(a.xyz,b.xyz,q);
  float w=sin(q*3.14159),an=w*(1.8+s.y*1.5);p.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*p.xz;p*=1.+w*(.12+s.y*.45);p.y+=w*(s.x-.5)*2.;
  float n=smoothstep(0.,1.,clamp(intro*1.8-s.x*.8,0.,1.));vec3 far=vec3(4.+s.x*9.,(s.y-.5)*13.,(s.x-.5)*8.);p=mix(far,p,n);
  p.xz=mat2(cos(Y),-sin(Y),sin(Y),cos(Y))*p.xz;
  vC=mix(col(C(from),from),col(C(to),to),q);vA=n*mix(a.a,b.a,q);
  if(SH>.5){p.x+=(p.y+3.2)*.12;vA*=clamp(1.-(p.y+3.2)*.1,.15,1.);p.y=-3.2;}
  vec4 mv=view*vec4(p,1.);vec4 c=proj*mv;
  if(SH<.5){vec2 d=(c.xy/c.w-m)*vec2(asp,1.);float l=length(d);float f=smoothstep(.20,0.,l);c.xy+=d/max(l,.001)*f*.045*c.w/vec2(asp,1.);}
  vC=mix(vC,vec3(.86,.90,1.),smoothstep(24.,33.,-mv.z)*.5);gl_Position=c;
  gl_PointSize=PR*(SH>.5?.34:.128)*proj[1][1]/-mv.z*.5;}`;
const FRAGMENT = `
precision highp float; uniform highp float SH; varying vec3 vC; varying float vA;
void main(){vec2 u=gl_PointCoord*2.-1.;float r2=dot(u,u);if(r2>1.||vA<.01)discard;
  if(SH>.5){gl_FragColor=vec4(.10,.18,.45,pow(1.-r2,1.5)*.030*vA);return;}
  vec3 n=vec3(u.x,-u.y,sqrt(1.-r2));float d=clamp(dot(n,normalize(vec3(-.4,.8,.6))),0.,1.),s=pow(clamp(dot(n,normalize(vec3(-.25,.55,1.))),0.,1.),30.);
  gl_FragColor=vec4(vC*(.62+.55*d)+s*.42,vA*smoothstep(1.,.8,r2));}`;

type Vec = [number, number, number];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => a.map((v) => v / Math.hypot(...a)) as Vec;
function lookAt(eye: Vec, at: Vec): number[] {
  const z = unit([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]);
  const x = unit(cross([0, 1, 0], z));
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
/** A 27 degree lens whose centre is moved right and up, so the shape sits beside the text. */
function lens(aspect: number): number[] {
  const near = 0.1;
  const far = 100;
  const f = 1 / Math.tan((27 * Math.PI) / 360);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, -0.47, -0.11, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0];
}

function program(gl: WebGLRenderingContext): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("WebGL program did not link");
  return p;
}

export function forms(el: HTMLElement, { flat, onLost }: { flat: boolean; onLost: () => void }) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: flat });
  if (!gl) throw new Error("WebGL is not available");
  const p = program(gl);
  gl.useProgram(p);
  for (const [name, data] of Object.entries(shapes())) {
    const at = gl.getAttribLocation(p, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, data.length / N, gl.FLOAT, false, 0, 0);
  }
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0, 0, 0, 0);
  canvas.addEventListener("webglcontextlost", () => {
    canvas.remove();
    onLost();
  });
  el.append(canvas);

  const where = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!where.has(name)) where.set(name, gl.getUniformLocation(p, name));
    return where.get(name)!;
  };
  const u = { T: 0, k: 1, from: 0, to: 0, intro: flat ? 1 : 0, PR: 1, Y: 0.58, tr: 0, ch: 0, asp: 1 };
  let mouse = [0, 0]; // eased camera drift
  let target = [0, 0];
  let hole = [9, 9]; // points move away from here
  let spin = 0;
  let time = 0;

  const size = () => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    const d = Math.min(1.75, devicePixelRatio);
    canvas.width = Math.floor(w * d);
    canvas.height = Math.floor(h * d);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
    u.PR = h * d;
    u.asp = w / h;
  };
  size();

  return {
    size,
    go(i: number) {
      time = 0;
      if (i === u.to) return;
      u.from = u.to;
      u.to = i;
      u.k = flat ? 1 : 0;
    },
    spin(d: number) {
      spin = d * 0.0055;
    },
    pointer(x: number, y: number) {
      target = [x, y];
      hole = [x, -y];
    },
    /** Moves on by dt seconds, or jumps to second `to` of the current job, and draws. */
    step(dt: number, to?: number) {
      time = to ?? time + dt;
      u.T += dt;
      u.intro = Math.min(1, u.intro + dt / 2.1);
      u.k = Math.min(1, u.k + dt / 1.7);
      u.Y += dt * 0.13 + spin;
      spin *= 0.94;
      const wait = u.intro < 1 && u.k === 1 ? 1.3 : 0.9;
      const tries = Math.min(TRIES, Math.max(0, (time - wait) / 0.5));
      const x = Math.min(1, Math.max(0, (time - 1.2) / 5.2));
      if (u.to === 0) u.tr = tries;
      if (u.to === 2) u.ch += (cheatAt(x) - u.ch) * Math.min(1, dt * 5 + (to === undefined ? 0 : 1));
      mouse = mouse.map((v, i) => v + (target[i] - v) * 0.05);

      const fit = Math.max(1, 1.6 / u.asp);
      gl.uniformMatrix4fv(at("view"), false, lookAt([mouse[0] * 1.6, 8.2 - mouse[1] * 1.8, 24.5 * fit], [0, -0.2, 0]));
      gl.uniformMatrix4fv(at("proj"), false, lens(u.asp));
      for (const [name, v] of Object.entries(u)) gl.uniform1f(at(name), v);
      gl.uniform2f(at("m"), hole[0], hole[1]);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const shadow of [1, 0]) {
        gl.depthMask(!shadow);
        gl.uniform1f(at("SH"), shadow);
        gl.drawArrays(gl.POINTS, 0, N);
      }
      return { i: u.to, k: Math.floor(tries), x, c: u.ch };
    },
  };
}

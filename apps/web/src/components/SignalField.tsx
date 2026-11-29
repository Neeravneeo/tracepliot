import { useEffect, useRef, useState } from 'react';

// One point sprite per wireframe triangle. Geometry stays on the GPU while
// the aperture, camera and scroll position change.
const vertex = `
attribute vec3 a_point;
attribute vec3 a_seed;
uniform vec2 u_size;
uniform vec2 u_camera;
uniform float u_show, u_scroll, u_journey, u_time, u_dpr;
varying vec3 v_color;
varying float v_angle, v_alpha;
void main() {
  vec3 p = a_point;
  float az = u_camera.x + u_time * .12 + (1. - pow(1.-u_show,3.)) * .24 + u_scroll * .56 + u_journey * .8;
  float ax = u_camera.y + .08 * sin(u_time * .16);
  p.xz = mat2(cos(az),-sin(az),sin(az),cos(az))*p.xz;
  p.yz = mat2(cos(ax),-sin(ax),sin(ax),cos(ax))*p.yz;
  float show = smoothstep(.080 + .16*a_seed.y,.637 + .15*a_seed.y,u_show);
  float burst = sin(show * 3.14159);
  p *= mix(.035,1.,show) + burst*a_seed.z*.52;
  p += burst * vec3(sin(a_seed.x*91.),cos(a_seed.y*83.),sin(a_seed.z*47.))*.45;
  float dust = step(.990,a_seed.z);
  p *= 1. + dust * (1.4 + .32*sin(u_time*.22+a_seed.y*23.));
  p += u_scroll * .09 * vec3(sin(a_seed.y*29.),cos(a_seed.x*21.),0.);
  float mobile = 1.-step(641.,u_size.x);
  vec2 center = mix(vec2(.5,.5),vec2(.714,.566),show);
  center.x += u_journey*.40 - u_scroll*.54;
  center = mix(center, vec2(.57-.18*u_scroll+.12*u_journey,.78-.23*u_scroll),mobile);
  float radius = mix(min(u_size.x*.255,u_size.y*.424),min(u_size.x*.39,u_size.y*.19),mobile)*(1.+.055*u_scroll);
  float perspective = 4.8/(4.8-p.z*.32);
  vec2 pos = center*u_size + vec2(p.x,-p.y)*radius*perspective;
  gl_Position=vec4(pos/u_size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  gl_PointSize = u_dpr * max(1.65,(3.7+4.8*a_seed.y+3.*p.z+9.*dust)*radius/290.)*mix(.38,1.,show);
  float flashPhase = (u_show-.72)/.112;
  gl_PointSize *= 1. + .14*exp(-flashPhase*flashPhase);
  float vein = .43*sin(a_point.x*5.+a_point.y*4.)+.30*cos(a_point.y*8.-a_point.z*3.)+.72*a_seed.x + .62*smoothstep(.44,.91,abs(a_point.y));
  v_color = vein>.48 ? vec3(1.,.69,.17) : vein>.03 ? vec3(.91,.81,1.) : vein>-.35 ? vec3(.57,.31,1.) : vec3(.19,.81,.69);
  v_angle = 6.28*a_seed.x + u_time*(.13+a_seed.y*.14);
  v_alpha = clamp(.64+p.z*.36,.23,.98)*(.68+.32*a_seed.y)*mix(1.,.43,dust)*smoothstep(0.,.14,u_show);
  v_alpha *= mix(.30,1.,smoothstep(.26,.54,u_show))*(.92+.08*u_show);
}`;
const fragment = `
precision mediump float;
varying vec3 v_color;
varying float v_angle, v_alpha;
uniform float u_light;
void main() {
  vec2 p = gl_PointCoord*2.-1.;
  p = mat2(cos(v_angle),-sin(v_angle),sin(v_angle),cos(v_angle))*p;
  float edge = max(-p.y, max(dot(p,vec2(.866,.5)),dot(p,vec2(-.866,.5))))-.43;
  float line = 1.-smoothstep(.035,.17,abs(edge));
  if(line<.015) discard;
  gl_FragColor = vec4(mix(v_color,v_color*.50,u_light),line*v_alpha);
}`;

function makeCloud() {
  const count = 14400;
  const data = new Float32Array(count * 6);
  let seed = 109;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const latitude = (i + .45 * random()) / count * 2 - 1;
    const longitude = i * 2.39996323 + .014 * random();
    const ring = Math.sqrt(1 - latitude * latitude);
    const x = ring * Math.cos(longitude), z = ring * Math.sin(longitude);
    const groove = .045*Math.cos(11*longitude + latitude*8) + .032*Math.sin(latitude*23 + 3*Math.sin(longitude*3));
    const fold = 1 + groove - .13*Math.exp(-32*z*z)*(1+latitude)*.5;
    data.set([
      1.14*x*fold, latitude*fold*(latitude < 0 ? .74 : 1.00) + .08*x - .10*x*x,
      .86*z*fold, random(), random(), random()
    ], i*6);
  }
  return data;
}

export default function SignalField({ light }: { light: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [contextVersion, setContextVersion] = useState(0);
  const [software, setSoftware] = useState(false);
  const settings = useRef({ light });
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    settings.current = { light };
    refresh.current();
  }, [light]);

  useEffect(() => {
    const el = canvas.current;
    const stage = el?.parentElement;
    const story = stage?.closest('.signal-story');
    if (!el || !stage || !story) return;
    const gl = software ? null : el.getContext('webgl', { alpha: true, antialias: false, depth: false });
    const cloud = makeCloud();
    let buffer: WebGLBuffer | null = null, program: WebGLProgram | null = null;
    let render: (show: number) => void;
    if (gl) {
      program = gl.createProgram();
      if (!program) { setSoftware(true); return; }
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex],[gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(type);
        if (!shader) continue;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); setSoftware(true); return; }
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, cloud, gl.STATIC_DRAW);
      for (const [name, offset] of [['a_point',0],['a_seed',12]] as const) {
        const id = gl.getAttribLocation(program,name);
        gl.enableVertexAttribArray(id);
        gl.vertexAttribPointer(id,3,gl.FLOAT,false,24,offset);
      }
      const linkedProgram = program;
      const uniform = (name: string) => gl.getUniformLocation(linkedProgram,name);
      const u = {size:uniform('u_size'), camera:uniform('u_camera'), show:uniform('u_show'), scroll:uniform('u_scroll'), journey:uniform('u_journey'), time:uniform('u_time'), dpr:uniform('u_dpr'), light:uniform('u_light')};
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0,0,0,0);
      render = show => {
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u.size,width,height);
        gl.uniform2f(u.camera,x,y);
        gl.uniform1f(u.show,show);
        gl.uniform1f(u.time,elapsed);
        gl.uniform1f(u.scroll,progress);
        gl.uniform1f(u.journey,journey);
        gl.uniform1f(u.dpr,dpr);
        gl.uniform1f(u.light,settings.current.light?1:0);
        gl.drawArrays(gl.POINTS,0,cloud.length/6);
      };
    } else {
      if (!software) { setSoftware(true); return; }
      const ctx = el.getContext('2d');
      if (!ctx) return;
      render = show => {
        const scroll = progress, travel = journey;
        const mobile = width < 641;
        const radius = mobile ? Math.min(width * .39, height * .19) : Math.min(width * .255, height * .424);
        const cx = width * (mobile ? .57 - .18 * scroll + .12 * travel : .5 + .214 * show - .54 * scroll + .4 * travel);
        const cy = height * (mobile ? .78 - .23 * scroll : .5 + .066 * show);
        const az = x + elapsed * .12 + .24 * show + .56 * scroll + .8 * travel;
        const ax = y + .08 * Math.sin(elapsed * .16);
        const ca = Math.cos(az), sa = Math.sin(az), cb = Math.cos(ax), sb = Math.sin(ax);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        // Sample the same cloud and batch triangle outlines into four color passes.
        const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        for (let i = 0; i < cloud.length; i += 24) {
          const px = cloud[i], py = cloud[i + 1], pz = cloud[i + 2];
          const seed = cloud[i + 3], size = cloud[i + 4];
          const t = Math.min(1, Math.max(0, (show - .08 - .16 * size) / .56));
          const reveal = t * t * (3 - 2 * t);
          const scale = radius * (.035 + .965 * reveal + Math.sin(Math.PI * reveal) * cloud[i + 5] * .52);
          const z = -sa * px + ca * pz;
          const sx = cx + scale * (ca * px + sa * pz), sy = cy - scale * (cb * py + sb * z);
          const angle = seed * Math.PI * 2 + elapsed * (.13 + size * .14);
          const r = Math.max(.85, (2.5 + size * 2 + z) * scale / 290);
          const dx = r * Math.cos(angle), dy = r * Math.sin(angle);
          const vein = .43 * Math.sin(px * 5 + py * 4) + .3 * Math.cos(py * 8 - pz * 3) + .72 * seed;
          const path = paths[vein > .48 ? 0 : vein > .03 ? 1 : vein > -.35 ? 2 : 3];
          path.moveTo(sx + dx, sy + dy);
          path.lineTo(sx - .5 * dx - .866 * dy, sy - .5 * dy + .866 * dx);
          path.lineTo(sx - .5 * dx + .866 * dy, sy - .5 * dy - .866 * dx);
          path.closePath();
        }
        const colors = settings.current.light ? ['#925c0b','#645278','#653da6','#227667'] : ['#ffb02b','#e8cfff','#9150ff','#30cfb0'];
        ctx.globalAlpha = .72 * Math.min(1, show / .14);
        ctx.lineWidth = .8;
        paths.forEach((path, i) => { ctx.strokeStyle = colors[i]; ctx.stroke(path); });
      };
    }
    let width = 0, height = 0, dpr = 1, request = 0, previous = 0, elapsed = 0;
    let targetX = 0, targetY = 0, x = 0, y = 0, visible = true;
    let progress = 0, goal = 0, journey = 0, journeyGoal = 0, contextLost = false;
    function draw(now: number) {
      if (!el) return;
      const dt = previous ? Math.min(now-previous,100) : 0;
      previous = now;
      elapsed += dt / 1000;
      const lerp = 1-Math.pow(.9,dt/(1000/60));
      x += (targetX-x)*lerp; y += (targetY-y)*lerp;
      const scrollLerp = 1 - Math.pow(.925, dt / (1000 / 60));
      progress += (goal - progress) * scrollLerp;
      journey += (journeyGoal - journey) * scrollLerp;
      const remaining = Math.max(0, 1 - elapsed / 3);
      render(1 - remaining * remaining);
      if (visible && !document.hidden) request = requestAnimationFrame(draw);
    }
    function restart() {
      cancelAnimationFrame(request);
      previous = 0;
      if (!contextLost && visible && !document.hidden) request=requestAnimationFrame(draw);
    }
    function scroll() {
      if (!stage || !story) return;
      const bounds = story.getBoundingClientRect();
      const traveled = Math.max(0, -bounds.top);
      const viewport = Math.max(1, height);
      goal = Math.min(1, traveled / viewport);
      journeyGoal = Math.min(1, Math.max(0, traveled - viewport) / Math.max(1, bounds.height - 2 * viewport));

      // Quiet the field behind later content and release it at the end of main.
      const dim = Math.min(1, Math.max(0, traveled / viewport - 0.9) / 0.7);
      const exit = Math.min(1, Math.max(0, bounds.bottom) / (viewport * 0.65));
      stage.style.opacity = String((1 - 0.82 * dim) * exit);
    }
    function pointer(e: PointerEvent) {
      targetX = -.075*(2*e.clientX/window.innerWidth-1);
      targetY = .05*(1-2*e.clientY/window.innerHeight);
    }
    const layout = new ResizeObserver(scroll);
    layout.observe(story);
    const resize = new ResizeObserver(() => {
      width=el.clientWidth; height=el.clientHeight; dpr=Math.min(devicePixelRatio||1,1.75);
      el.width=Math.max(1,Math.round(width*dpr)); el.height=Math.max(1,Math.round(height*dpr));
      gl?.viewport(0,0,el.width,el.height); scroll(); restart();
    });
    const observer = new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;restart()});
    resize.observe(el); observer.observe(el);
    window.addEventListener('pointermove',pointer,{passive:true});
    window.addEventListener('scroll',scroll,{passive:true});
    document.addEventListener('visibilitychange',restart);
    el.dataset.ready=software ? '2d' : 'webgl';
    const lost = (event: Event) => { event.preventDefault(); contextLost=true; cancelAnimationFrame(request); delete el.dataset.ready; setSoftware(true); };
    const restored = () => setContextVersion(version => version + 1);
    el.addEventListener('webglcontextlost',lost);
    el.addEventListener('webglcontextrestored',restored);
    refresh.current=restart;
    return () => {
      refresh.current=()=>{};
      cancelAnimationFrame(request); resize.disconnect(); layout.disconnect(); observer.disconnect();
      stage.style.removeProperty('opacity');
      window.removeEventListener('pointermove',pointer); window.removeEventListener('scroll',scroll);
      document.removeEventListener('visibilitychange',restart);
      el.removeEventListener('webglcontextlost',lost); el.removeEventListener('webglcontextrestored',restored); delete el.dataset.ready;
      gl?.deleteBuffer(buffer); gl?.deleteProgram(program);
    };
  }, [contextVersion, software]);
  return <canvas key={software ? "2d" : "webgl"} ref={canvas} aria-hidden="true" />;
}

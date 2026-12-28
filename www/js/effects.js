// Effect library. Each effect is one GLSL snippet plus its controls: [label, min, max, default] or [label, '#color'].
// In a snippet: uv (y up), S(uv) reads the previous pass, O(uv) the effect's input, R is the frame size in project
// pixels, T is time in seconds, pass is the pass number. Colors are premultiplied by alpha.
const angle = (d = 0) => ['Angle', -360, 360, d], amt = (d, m = 1) => ['Amount', 0, m, d], spd = (d = 1) => ['Speed', 0, 10, d];
const cx = ['Center X', 0, 1, .5], cy = ['Center Y', 0, 1, .5], prog = ['Visible', 0, 1, .5], seed = ['Seed', 0, 100, 1];
const color = (body, p) => ({ p, f: `vec4 c=S(uv);vec3 k=c.a>0.?c.rgb/c.a:vec3(0);${body}o=vec4(clamp(k,0.,1.)*c.a,c.a);` });
const warp = (body, p) => ({ p, f: `vec2 q=uv;${body}o=S(q);` });
const particles = (body, p) => ({ p, f: `vec4 c=S(uv);float g=0.;vec2 a=vec2(R.x/R.y,1.);${body}g=clamp(g,0.,1.);o=vec4(c.rgb*(1.-g*p_solid)+p_color*g,max(c.a,g));` });
const glowish = (tint) => ({
  passes: 3, p: { amount: ['Strength', 0, 4, 1.2], radius: ['Radius', 0, 200, 40], threshold: ['Threshold', 0, 1, .5], ...(tint ? { color: ['Color', tint] } : {}) },
  f: `if(pass<.5){vec4 s=vec4(0);float w=0.;for(int i=-12;i<=12;i++){float k=float(i)/12.;vec4 c=S(uv+vec2(k*p_radius,0)/R);float g=exp(-3.*k*k);s+=c*smoothstep(p_threshold-.1,p_threshold+.1,luma(c.rgb))*g;w+=g;}o=s/w;}
else if(pass<1.5)o=blur(vec2(0,1),p_radius);
else{vec4 c=O(uv),g=S(uv)*p_amount;${tint ? 'g.rgb=luma(g.rgb)*p_color*1.6;' : ''}o=vec4(1.-(1.-min(c.rgb,1.))*(1.-min(g.rgb,1.)),clamp(c.a+g.a*(1.-c.a),0.,1.));}`,
});

const F = {
  Blur: {
    blur: ['Gaussian blur', { passes: 2, p: { radius: ['Radius', 0, 200, 20] }, f: `o=blur(pass<.5?vec2(1,0):vec2(0,1),p_radius);` }],
    dirblur: ['Motion streak', { p: { length: ['Length', 0, 400, 60], angle: angle() }, f: `vec4 s=vec4(0);for(int i=0;i<32;i++)s+=S(uv+rot(p_angle)*vec2((float(i)+rnd(uv*R)-16.)/32.*p_length,0)/R);o=s/32.;` }],
    zoomblur: ['Rush blur', { p: { amount: amt(.25), cx, cy }, f: `vec2 m=vec2(p_cx,1.-p_cy);vec4 s=vec4(0);for(int i=0;i<32;i++)s+=S(m+(uv-m)*(1.-p_amount*(float(i)+rnd(uv*R))/32.));o=s/32.;` }],
    spinblur: ['Spin blur', { p: { amount: ['Degrees', 0, 90, 12], cx, cy }, f: `vec2 m=vec2(p_cx,1.-p_cy);vec4 s=vec4(0);for(int i=0;i<32;i++)s+=S(m+rot((float(i)+rnd(uv*R)-16.)/32.*p_amount)*((uv-m)*R)/R);o=s/32.;` }],
    tilt: ['Miniature focus', { passes: 2, p: { radius: ['Radius', 0, 100, 24], cy, width: ['Sharp band', 0, 1, .25] }, f: `o=blur(pass<.5?vec2(1,0):vec2(0,1),p_radius*smoothstep(p_width*.5,p_width*.5+.3,abs(uv.y-1.+p_cy)));` }],
    pixel: ['Pixel mosaic', { p: { size: ['Block size', 1, 200, 24] }, f: `vec2 b=vec2(max(p_size,1.))/R;o=S((floor(uv/b)+.5)*b);` }],
    iris2: ['Lens blur', { p: { radius: ['Radius', 0, 80, 16], shine: ['Highlights', 0, 6, 2] }, f: `vec4 s=vec4(0);float w=0.;for(int i=0;i<60;i++){float a=float(i)*2.39996,r=sqrt((float(i)+.5)/60.);vec4 c=S(uv+vec2(cos(a),sin(a))*r*p_radius/R);float g=1.+pow(luma(c.rgb),6.)*p_shine*4.;s+=c*g;w+=g;}o=s/w;` }],
    focus: ['Round focus', { passes: 2, p: { radius: ['Radius', 0, 120, 30], size: ['Sharp area', 0, 1, .3], cx, cy }, f: `float k=smoothstep(p_size,p_size+.35,length((uv-vec2(p_cx,1.-p_cy))*R)/R.y);o=blur(pass<.5?vec2(1,0):vec2(0,1),p_radius*k);` }],
    smooth: ['Skin smooth', { p: { amount: amt(.7), size: ['Size', 1, 20, 6] }, f: `vec4 c=S(uv),s=vec4(0);float w=0.;for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){vec4 q=S(uv+vec2(x,y)*p_size*.5/R);vec3 d=q.rgb-c.rgb;float g=exp(-dot(d,d)*90.);s+=q*g;w+=g;}o=mix(c,s/w,p_amount);` }],
  },
  Glow: {
    glow: ['Soft glow', glowish()],
    ember: ['Ember halo', glowish('#ff5a36')],
    rays: ['Sun shafts', { p: { amount: ['Strength', 0, 4, 1.2], length: ['Length', 0, 1, .5], threshold: ['Threshold', 0, 1, .6], cx, cy: ['Center Y', 0, 1, .1] }, f: `vec2 m=vec2(p_cx,1.-p_cy);vec4 s=vec4(0);for(int i=0;i<40;i++){float k=(float(i)+rnd(uv*R))/40.;vec4 c=S(mix(uv,m,k*p_length));s+=c*smoothstep(p_threshold,1.,luma(c.rgb))*(1.-k);}s*=p_amount/14.;vec4 c=S(uv);o=vec4(min(c.rgb+s.rgb,1.),clamp(c.a+s.a,0.,1.));` }],
    neon: ['Neon lines', { p: { color: ['Color', '#35f2c4'], width: ['Width', 1, 12, 3], amount: ['Strength', 0, 8, 3], keep: ['Keep image', 0, 1, .2] }, f: `float e=edge(uv,p_width)*p_amount;vec4 c=S(uv);e=clamp(e,0.,1.);o=vec4(min(c.rgb*p_keep+p_color*e+vec3(pow(e,4.))*.5,1.),max(c.a*p_keep,e));` }],
    sweep: ['Light sweep', { p: { pos: ['Position', -.5, 1.5, .5], width: ['Width', .01, .6, .12], angle: ['Angle', -360, 360, 25], amount: ['Strength', 0, 3, 1], color: ['Color', '#fff4dc'] }, f: `vec4 c=S(uv);vec2 n=rot(p_angle)*vec2(1,0);float d=dot((uv-.5)*vec2(R.x/R.y,1.),n)+.5-p_pos,g=exp(-d*d/(p_width*p_width*.25));o=vec4(min(c.rgb+p_color*g*p_amount*c.a*(.35+luma(c.rgb)),c.a),c.a);` }],
    star: ['Star glint', { p: { length: ['Length', 0, 400, 140], threshold: ['Threshold', 0, 1, .82], amount: ['Strength', 0, 4, 1.4], angle: angle(20) }, f: `vec4 c=S(uv);vec3 s=vec3(0);for(int k=0;k<4;k++){vec2 d=rot(p_angle+float(k)*90.)*vec2(p_length,0)/R;for(int i=1;i<=14;i++){float f=float(i)/14.;vec3 q=S(uv+d*f).rgb;s+=q*smoothstep(p_threshold,1.,luma(q))*(1.-f)*(1.-f);}}s*=p_amount*.45;o=vec4(1.-(1.-c.rgb)*(1.-min(s,1.)),max(c.a,luma(min(s,1.))));` }],
    inner: ['Inner glow', { p: { size: ['Size', 1, 120, 26], amount: ['Strength', 0, 3, 1.2], color: ['Color', '#7fe7ff'] }, f: `vec4 c=S(uv);float a=0.;for(int i=0;i<32;i++){float g=float(i)*.19635;vec2 d=vec2(cos(g),sin(g))*p_size/R;a+=S(uv+d).a+S(uv+d*.5).a;}a=1.-a/64.;o=vec4(min(c.rgb+p_color*a*p_amount*c.a*1.8,c.a),c.a);` }],
  },
  Color: {
    basic: ['Light & color', color(`k=(k-.5)*p_contrast+.5+p_bright;k=mix(vec3(luma(k)),k,p_sat);`, { bright: ['Brightness', -1, 1, 0], contrast: ['Contrast', 0, 3, 1.1], sat: ['Saturation', 0, 3, 1.1] })],
    exposure: ['Exposure', color(`k=pow(max(k*exp2(p_stops),0.),vec3(1./max(p_gamma,.05)));`, { stops: ['Stops', -4, 4, .5], gamma: ['Gamma', .1, 4, 1] })],
    hue: ['Hue shift', color(`vec3 h=hsv(k);h.x=fract(h.x+p_angle/360.);k=rgb(h);`, { angle: angle(40) })],
    temp: ['Temperature', color(`k*=vec3(1.+p_warm*.35,1.+p_tint*-.2,1.-p_warm*.35);`, { warm: ['Warmth', -1, 1, .4], tint: ['Green / pink', -1, 1, 0] })],
    vibrance: ['Vibrance', color(`float m=max(k.r,max(k.g,k.b)),n=min(k.r,min(k.g,k.b));k=mix(vec3(luma(k)),k,1.+p_amount*(1.-(m-n)));`, { amount: ['Amount', -1, 3, .8] })],
    mono: ['Black & white', color(`k=mix(k,vec3(luma(k)),p_amount);`, { amount: amt(1) })],
    tint: ['Tint', color(`k=mix(k,luma(k)*p_color*1.5,p_amount);`, { color: ['Color', '#e8a35c'], amount: amt(.6) })],
    duo: ['Two-tone', color(`k=mix(k,mix(p_dark,p_light,smoothstep(0.,1.,luma(k))),p_amount);`, { dark: ['Shadows', '#14233f'], light: ['Highlights', '#ffc27a'], amount: amt(1) })],
    matte: ['Faded film', color(`k=k*(1.-p_lift)+p_lift*vec3(.32,.3,.36);k=mix(k,k*k*(3.-2.*k),.4);`, { lift: ['Fade', 0, 1, .35] })],
    invert: ['Invert', color(`k=mix(k,1.-k,p_amount);`, { amount: amt(1) })],
    poster: ['Posterize', color(`float n=max(p_levels,2.)-1.;k=floor(k*n+.5)/n;`, { levels: ['Levels', 2, 24, 5] })],
    thresh: ['Ink stamp', color(`k=vec3(smoothstep(p_level-p_soft,p_level+p_soft+.001,luma(k)));`, { level: ['Level', 0, 1, .5], soft: ['Softness', 0, .5, .03] })],
    tone: ['Shadows & highlights', color(`float l=luma(k);k+=k*p_shadows*(1.-smoothstep(0.,.55,l))*1.4;k=mix(k,k*(1.-p_high*.55),smoothstep(.45,1.,l));k=mix(k,k+(k-.5)*.3,p_mid);`, { shadows: ['Lift shadows', -1, 1, .4], high: ['Hold highlights', -1, 1, .3], mid: ['Midtone punch', -1, 1, 0] })],
    wheels: ['Color balance', color(`float l=luma(k);k+=(p_low-.5)*(1.-l)*(1.-l)*p_amount+(p_mids-.5)*l*(1.-l)*2.*p_amount+(p_highs-.5)*l*l*p_amount;`, { low: ['Shadows', '#6f7c94'], mids: ['Midtones', '#808080'], highs: ['Highlights', '#9b8468'], amount: amt(1, 2) })],
    keep: ['Keep one color', color(`vec3 h=hsv(k),g=hsv(p_color);float d=abs(fract(h.x-g.x+.5)-.5);k=mix(vec3(luma(k)),k,(1.-smoothstep(p_range*.5,p_range*.5+.06,d))*smoothstep(.08,.25,h.y));`, { color: ['Color', '#e03a2f'], range: ['Range', 0, .5, .12] })],
    swap: ['Change a color', color(`vec3 h=hsv(k),a=hsv(p_from),b=hsv(p_to);float d=abs(fract(h.x-a.x+.5)-.5),m=(1.-smoothstep(p_range*.5,p_range*.5+.05,d))*smoothstep(.08,.25,h.y);h.x=fract(h.x+(b.x-a.x));h.y*=mix(1.,b.y/max(a.y,.05),.6);k=mix(k,rgb(clamp(h,0.,1.)),m);`, { from: ['From', '#2f6fe0'], to: ['To', '#e03a8c'], range: ['Range', 0, .5, .12] })],
    spectrum: ['Rainbow map', color(`k=mix(k,rgb(vec3(fract(luma(k)*p_cycles+T*p_speed*.2),.85,.35+.65*luma(k))),p_amount);`, { cycles: ['Cycles', .1, 6, 1], speed: spd(0), amount: amt(1) })],
    heatmap: ['Heat camera', color(`float l=luma(k);k=mix(k,clamp(vec3(l*2.2-.35,sin(l*3.1416)*1.1-.15+l*.25,cos(l*3.6)*.8),0.,1.),p_amount);`, { amount: amt(1) })],
    nightv: ['Night vision', color(`float l=pow(luma(k),.7)*1.25+(rnd(uv*R+floor(T*24.))-.5)*p_noise;k=vec3(.12,1.,.28)*l*(1.-dot(uv-.5,uv-.5)*1.6);`, { noise: ['Noise', 0, 1, .22] })],
    ramp: ['Gradient wash', color(`vec2 n=rot(p_angle)*vec2(1,0);vec3 g=mix(p_from,p_to,clamp(dot(uv-.5,n)+.5,0.,1.));k=mix(k,1.-(1.-k)*(1.-g*.8),p_amount);`, { from: ['From', '#3a2a8c'], to: ['To', '#ff8a5c'], angle: angle(90), amount: amt(.6) })],
    detail: ['Detail boost', { p: { amount: ['Amount', 0, 4, 1.2], size: ['Size', .5, 6, 1.5] }, f: `vec4 c=S(uv);vec2 d=p_size/R;vec3 lo=c.rgb,hi=c.rgb,s=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 q=S(uv+vec2(x,y)*d).rgb;lo=min(lo,q);hi=max(hi,q);s+=q;}vec3 k=c.rgb+(c.rgb-s/9.)*p_amount*2.;o=vec4(clamp(mix(k,clamp(k,lo,hi),.65),0.,c.a),c.a);` }],
  },
  Glitch: {
    split: ['Color split', { p: { amount: ['Distance', 0, 200, 14], angle: angle() }, f: `vec2 d=rot(p_angle)*vec2(p_amount,0)/R;vec4 a=S(uv+d),b=S(uv),c=S(uv-d);o=vec4(a.r,b.g,c.b,max(a.a,max(b.a,c.a)));` }],
    glitch: ['Signal tear', { p: { amount: amt(.5), speed: ['Speed', 0, 30, 12], bands: ['Bands', 2, 80, 18], seed }, f: `float n=floor(T*p_speed)+p_seed;float y=floor(uv.y*p_bands),r=rnd(vec2(y,n)),j=(rnd(vec2(n,y+7.))-.5)*step(1.-p_amount*.6,r)*p_amount*.5;vec2 q=uv+vec2(j,0);vec2 d=vec2(p_amount*.02*rnd(vec2(n,3.)),0);vec4 a=S(q+d),b=S(q),c=S(q-d);o=vec4(a.r,b.g,c.b,max(a.a,max(b.a,c.a)));` }],
    blocks: ['Broken blocks', { p: { amount: amt(.4), size: ['Block size', 8, 400, 90], speed: ['Speed', 0, 30, 10], seed }, f: `float n=floor(T*p_speed)+p_seed;vec2 b=floor(uv*R/vec2(p_size*1.7,p_size*.6));float r=rnd(b+n*1.7);vec2 q=uv;if(r<p_amount*.5)q+=(vec2(rnd(b+n),rnd(b-n))-.5)*.3;vec4 c=S(q);if(r<p_amount*.12)c.rgb=c.a-c.rgb;o=c;` }],
    tape: ['Worn tape', { p: { amount: amt(.6), speed: spd(1) }, f: `float n=floor(T*24.*p_speed);float w=(rnd(vec2(floor(uv.y*R.y/3.),n))-.5)*.006*p_amount+sin(uv.y*9.+T*p_speed*2.)*.003*p_amount;float b=smoothstep(.06,0.,abs(fract(uv.y+T*.13*p_speed)-.5))*p_amount;vec2 q=uv+vec2(w+b*(rnd(vec2(uv.y*R.y,n))-.5)*.08,0);vec4 c=S(q);c.r=S(q+vec2(.004*p_amount,0)).r;c.b=S(q-vec2(.005*p_amount,0)).b;c.rgb+=(rnd(uv*R+n)-.5)*.16*p_amount*c.a+b*.12*c.a;o=vec4(clamp(c.rgb,0.,c.a),c.a);` }],
    lines: ['Scan lines', { p: { amount: amt(.4), size: ['Spacing', 2, 40, 6], speed: spd(1) }, f: `vec4 c=S(uv);c.rgb*=1.-p_amount*(.5+.5*sin((uv.y*R.y/p_size+T*p_speed)*6.2832));o=c;` }],
    grain: ['Film grain', { p: { amount: amt(.2), size: ['Size', 1, 8, 2] }, f: `vec4 c=S(uv);float g=rnd(floor(uv*R/p_size)+fract(floor(T*24.)*.137)*91.)-.5;o=vec4(clamp(c.rgb+g*p_amount*c.a,0.,c.a),c.a);` }],
    damage: ['Damaged film', { p: { amount: amt(.6), scratch: ['Scratches', 0, 1, .5], dust: ['Dust', 0, 1, .5], speed: ['Speed', 0, 30, 14] }, f: `float n=floor(T*p_speed);vec4 c=S(uv+vec2(0,(rnd(vec2(n,2.))-.5)*.006*p_amount));float s=0.;for(int i=0;i<4;i++){float x=rnd(vec2(float(i),floor(n/3.)))+(rnd(vec2(n,float(i)))-.5)*.004;s+=smoothstep(1.6/R.x,0.,abs(uv.x-x))*step(.45,rnd(vec2(float(i)+4.,floor(n/3.))))*step(.25,noise(vec2(uv.y*6.,n+float(i))));}float d=0.;for(int i=0;i<6;i++){vec2 q=vec2(rnd(vec2(float(i),n)),rnd(vec2(n,float(i)+9.)));float r=(2.+7.*rnd(q+n))*(.7+.6*noise(uv*R/7.));d+=smoothstep(r,r*.6,length((uv-q)*R));}c.rgb=mix(c.rgb,c.rgb*.25,clamp(d,0.,1.)*p_dust*p_amount);c.rgb+=s*p_scratch*p_amount*.5*c.a;c.rgb*=1.+(rnd(vec2(n,5.))-.5)*.16*p_amount;o=vec4(clamp(c.rgb,0.,c.a),c.a);` }],
    static_: ['No signal', { p: { amount: amt(.7), size: ['Size', 1, 20, 4], speed: ['Speed', 0, 60, 24] }, f: `vec4 c=S(uv);float n=rnd(floor(uv*R/vec2(p_size*2.,p_size))+floor(T*p_speed)*7.3);n*=.75+.25*sin(uv.y*30.+T*9.);o=vec4(mix(c.rgb,vec3(n)*c.a,p_amount),c.a);` }],
    smear: ['Pixel smear', { p: { length: ['Length', 0, 800, 220], threshold: ['Threshold', 0, 1, .45], angle: angle(90) }, f: `vec2 d=rot(p_angle)*vec2(p_length,0)/R/40.;vec4 c=S(uv);for(int i=1;i<=40;i++){vec4 q=S(uv+d*float(i));float l=luma(q.rgb);if(l>p_threshold&&l>luma(c.rgb))c=q;}o=c;` }],
    interlace: ['Interlace', { p: { amount: ['Distance', 0, 120, 16], size: ['Line height', 1, 40, 4], speed: ['Speed', 0, 30, 8] }, f: `float r=mod(floor(uv.y*R.y/p_size),2.)*2.-1.;o=S(uv+vec2(r*p_amount*(.6+.4*sin(T*p_speed))/R.x,0));` }],
  },
  Distort: {
    shake: ['Hand shake', warp(`float t=T*p_speed;vec2 d=vec2(noise(vec2(t,1.))-.5,noise(vec2(3.,t))-.5)*p_amount*2./R;q=.5+rot((noise(vec2(t,9.))-.5)*p_twist)*((uv-.5)*R/p_zoom)/R+d;`, { amount: ['Distance', 0, 300, 40], twist: ['Twist', 0, 45, 4], speed: ['Speed', 0, 40, 10], zoom: ['Zoom in', 1, 2, 1.08] })],
    punch: ['Punch zoom', warp(`vec2 m=vec2(p_cx,1.-p_cy);q=m+(uv-m)/max(p_zoom,.01);`, { zoom: ['Zoom', .1, 6, 1.4], cx, cy })],
    wave: ['Wave', warp(`q.x+=sin(uv.y*R.y/p_size*6.2832+T*p_speed*3.)*p_amount/R.x;`, { amount: ['Height', 0, 200, 20], size: ['Length', 20, 1000, 220], speed: spd(1) })],
    ripple: ['Water ripple', warp(`vec2 m=vec2(p_cx,1.-p_cy),d=(uv-m)*R;float r=length(d)+.01;q=uv+d/r*sin(r/p_size*6.2832-T*p_speed*4.)*p_amount*exp(-r/R.y*2.)/R;`, { amount: ['Height', 0, 200, 24], size: ['Length', 10, 600, 90], speed: spd(1), cx, cy })],
    twirl: ['Twirl', warp(`vec2 m=vec2(p_cx,1.-p_cy),d=(uv-m)*R;float k=1.-clamp(length(d)/p_radius,0.,1.);q=m+rot(p_angle*k*k)*d/R;`, { angle: ['Angle', -1080, 1080, 160], radius: ['Radius', 10, 2000, 600], cx, cy })],
    bulge: ['Bulge / pinch', warp(`vec2 m=vec2(p_cx,1.-p_cy),d=(uv-m)*R;float r=clamp(length(d)/p_radius,0.,1.);q=m+d*mix(1.,mix(1.,r*r,.7),p_amount*(1.-r))/R;`, { amount: ['Amount', -2, 1, .8], radius: ['Radius', 10, 2000, 500], cx, cy })],
    lens: ['Wide lens', warp(`vec2 d=uv-.5;q=.5+d*(1.+p_amount*dot(d,d)*2.)/(1.+max(p_amount,0.)*.5);`, { amount: ['Amount', -1, 3, .8] })],
    kaleido: ['Kaleidoscope', warp(`vec2 d=(uv-.5)*R;float s=6.2832/max(floor(p_sides),1.),a=mod(atan(d.y,d.x)+p_angle/57.2958,s);a=abs(a-s*.5);q=.5+vec2(cos(a),sin(a))*length(d)/R;q=1.-abs(1.-mod(q,2.));`, { sides: ['Sides', 2, 24, 6], angle: angle() })],
    mirror: ['Mirror', warp(`vec2 n=rot(p_angle)*vec2(1,0),d=(uv-.5)*R;float s=dot(d,n)-p_shift;if(s>0.)d-=2.*s*n;q=.5+d/R;`, { angle: angle(), shift: ['Shift', -1000, 1000, 0] })],
    tile: ['Tile scroll', warp(`q=(uv-.5)*p_count+.5+vec2(p_x,-p_y);q=p_flip>.5?1.-abs(1.-mod(q,2.)):fract(q);`, { count: ['Tiles', .2, 12, 2], x: ['Scroll X', -10, 10, 0], y: ['Scroll Y', -10, 10, 0], flip: ['Mirror edges', 0, 1, 1] })],
    heat: ['Heat haze', warp(`q+=(vec2(noise(uv*R/p_size+vec2(0,-T*p_speed*2.)),noise(uv*R/p_size+vec2(40,-T*p_speed*2.)))-.5)*p_amount/R;`, { amount: ['Amount', 0, 200, 24], size: ['Size', 4, 300, 50], speed: spd(1) })],
    skew: ['Skew & squeeze', warp(`vec2 d=uv-.5;d.x+=d.y*p_x;d.y+=d.x*p_y;d/=vec2(max(p_w,.02),max(p_h,.02));q=.5+d;if(p_wrap>.5)q=1.-abs(1.-mod(q,2.));`, { x: ['Skew X', -3, 3, .3], y: ['Skew Y', -3, 3, 0], w: ['Width', .05, 4, 1], h: ['Height', .05, 4, 1], wrap: ['Mirror edges', 0, 1, 0] })],
    tunnel: ['Endless tunnel', warp(`vec2 d=(uv-.5)*vec2(R.x/R.y,1.);float r=length(d)+1e-3,a=atan(d.y,d.x)/6.2832;q=vec2(fract(a*p_repeat+r*p_twist),1.-abs(1.-mod(p_depth*.35/r+T*p_speed*.5,2.)));q=1.-abs(1.-2.*q);`, { depth: ['Depth', .1, 4, 1], repeat: ['Repeat', 1, 8, 2], twist: ['Twist', -3, 3, 0], speed: spd(1) })],
    polar: ['Tiny planet', warp(`vec2 d=(uv-.5)*vec2(R.x/R.y,1.);float a=fract(atan(d.y,d.x)/6.2832+p_angle/360.);vec2 g=vec2(1.-abs(1.-2.*a),clamp(pow(length(d)*2.,p_zoom),0.,1.));q=mix(uv,g,p_amount);`, { amount: amt(1), zoom: ['Curve', .2, 3, 1], angle: angle() })],
    flow: ['Liquid flow', warp(`for(int i=1;i<4;i++){float f=float(i);q+=vec2(sin(q.y*p_size*f+T*p_speed*.8+f),cos(q.x*p_size*f+T*p_speed*.7+f*2.))*p_amount/(R*f);}`, { amount: ['Amount', 0, 300, 50], size: ['Detail', 1, 40, 9], speed: spd(1) })],
    cloth: ['Cloth in wind', { p: { amount: ['Amount', 0, 200, 50], size: ['Fold size', 40, 1200, 380], speed: spd(1.2), shade: ['Shading', 0, 2, .8] }, f: `float x=uv.x*R.x/p_size*6.2832,t=T*p_speed*3.,k=uv.x;float h=sin(x-t+uv.y*2.2)+.45*sin(x*1.9-t*1.6-uv.y*3.1),s=cos(x-t+uv.y*2.2)+.85*cos(x*1.9-t*1.6-uv.y*3.1);vec4 c=S(uv+vec2(h*.25,h)*p_amount*k/R);c.rgb=clamp(c.rgb*(1.+s*p_shade*.28*k),0.,c.a);o=c;` }],
    lumawarp: ['Brightness warp', warp(`float e=3.;vec2 d=vec2(luma(S(uv+vec2(e,0)/R).rgb)-luma(S(uv-vec2(e,0)/R).rgb),luma(S(uv+vec2(0,e)/R).rgb)-luma(S(uv-vec2(0,e)/R).rgb));q=uv+(d*p_edges+rot(p_angle)*vec2(luma(S(uv).rgb)-.5,0))*p_amount/R;`, { amount: ['Amount', -400, 400, 80], edges: ['Follow edges', 0, 4, 1], angle: angle(90) })],
    shatter: ['Shatter', { p: { amount: ['Break', 0, 1, .4], size: ['Piece size', 30, 600, 170], spin: ['Spin', 0, 4, 1], seed }, f: `vec2 g=uv*R/p_size,b=floor(g),m=vec2(0);float best=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=b+vec2(x,y),q=c+vec2(rnd(c+p_seed),rnd(c+p_seed+31.));float d=length(g-q);if(d<best){best=d;m=q;}}float r=rnd(m+p_seed),k=p_amount*p_amount;vec2 c=m*p_size/R,dir=(c-.5)*1.4+vec2(r-.5,rnd(m-3.)-.9)*1.2;vec2 q=c+rot((r-.5)*720.*k*p_spin)*((uv-c-dir*k*.55)*R)/R;o=S(q)*(1.-smoothstep(.75,1.,p_amount));` }],
    glass: ['Glass blocks', warp(`vec2 g=uv*R/p_size,f=fract(g)-.5;q=uv-f*p_amount*p_size/R*(.4+dot(f,f)*2.);`, { size: ['Size', 10, 400, 90], amount: ['Bend', -3, 3, 1] })],
  },
  Style: {
    vignette: ['Vignette', { p: { amount: amt(.6), size: ['Size', 0, 1.5, .7], soft: ['Softness', .01, 1.5, .6] }, f: `vec4 c=S(uv);float d=length((uv-.5)*vec2(1.2,1.2));c.rgb*=1.-p_amount*smoothstep(p_size*.7,p_size*.7+p_soft,d);o=c;` }],
    shadow: ['Drop shadow', { passes: 3, p: { dist: ['Distance', 0, 300, 24], angle: angle(45), radius: ['Softness', 0, 200, 24], amount: ['Opacity', 0, 1, .6], color: ['Color', '#000000'] }, f: `if(pass<1.5)o=blur(pass<.5?vec2(1,0):vec2(0,1),p_radius);else{vec2 d=rot(-p_angle)*vec2(p_dist,0)/R;float a=S(uv-d).a*p_amount;vec4 c=O(uv);o=c+vec4(p_color*a,a)*(1.-c.a);}` }],
    outline: ['Outline', { p: { width: ['Width', 0, 60, 10], color: ['Color', '#ffffff'] }, f: `float a=0.;for(int i=0;i<32;i++){float g=float(i)*.19635;vec2 d=vec2(cos(g),sin(g))*p_width/R;a=max(a,max(S(uv+d).a,S(uv+d*.5).a));}vec4 c=S(uv);o=c+vec4(p_color*a,a)*(1.-c.a);` }],
    sharpen: ['Sharpen', { p: { amount: amt(.8, 4), size: ['Size', 1, 10, 2] }, f: `vec2 d=p_size/R;vec4 c=S(uv),b=(S(uv+vec2(d.x,0))+S(uv-vec2(d.x,0))+S(uv+vec2(0,d.y))+S(uv-vec2(0,d.y)))/4.;o=vec4(clamp(c.rgb+(c.rgb-b.rgb)*p_amount,0.,c.a),c.a);` }],
    sketch: ['Pencil sketch', { p: { width: ['Width', 1, 10, 2], amount: ['Strength', 0, 8, 3], paper: ['Paper', '#f4efe4'], ink: ['Ink', '#26221d'] }, f: `float a=S(uv).a,e=clamp(edge(uv,p_width)*p_amount,0.,1.);o=vec4(mix(p_paper,p_ink,e)*a,a);` }],
    emboss: ['Emboss', { p: { size: ['Size', 1, 12, 3], angle: angle(45), amount: ['Strength', 0, 6, 2] }, f: `vec2 d=rot(p_angle)*vec2(p_size,0)/R;float a=S(uv).a;o=vec4(clamp(vec3(.5+(luma(S(uv+d).rgb)-luma(S(uv-d).rgb))*p_amount),0.,1.)*a,a);` }],
    dots: ['Print dots', { p: { size: ['Dot size', 4, 80, 14], angle: angle(30), ink: ['Ink', '#1b1b2b'], paper: ['Paper', '#f7f1e6'] }, f: `mat2 m=rot(p_angle);vec2 g=m*(uv*R)/p_size,h=(floor(g)+.5);vec4 c=S(transpose(m)*h*p_size/R);float a=S(uv).a,r=sqrt(1.-luma(c.rgb))*.72;o=vec4(mix(p_ink,p_paper,smoothstep(r-.08,r+.08,length(g-h)))*a,a);` }],
    flash: ['Flash', color(`k=mix(k,p_color,p_amount);`, { amount: amt(.5), color: ['Color', '#ffffff'] })],
    strobe: ['Strobe', color(`k=mix(k,p_color,p_amount*step(.5,fract(T*p_speed)));`, { amount: amt(1), speed: ['Per second', .5, 15, 4], color: ['Color', '#000000'] })],
    leak: ['Light leak', { p: { amount: amt(.7), color: ['Color', '#ff7a3c'], speed: spd(1) }, f: `vec4 c=S(uv);float n=noise(uv*1.6+vec2(T*p_speed*.35,T*p_speed*.2)),g=smoothstep(.35,.95,n+length(uv-.5)*.5)*p_amount;vec3 l=mix(p_color,vec3(1,.85,.5),n*n)*g;o=vec4(1.-(1.-c.rgb)*(1.-l*c.a),c.a);` }],
    bars: ['Cinema bars', { p: { amount: ['Height', 0, .5, .12], color: ['Color', '#000000'] }, f: `vec4 c=S(uv);o=(uv.y<p_amount||uv.y>1.-p_amount)?vec4(p_color,1):c;` }],
    contour: ['Contour trace', { p: { lines: ['Lines', 1, 20, 6], width: ['Width', .5, 8, 2], color: ['Color', '#ff5a4e'], dash: ['Dashes', 0, 1, 0], keep: ['Keep image', 0, 1, .15] }, f: `vec2 e=1./R;float l=luma(S(uv).rgb),gx=luma(S(uv+vec2(e.x*2.,0)).rgb)-luma(S(uv-vec2(e.x*2.,0)).rgb),gy=luma(S(uv+vec2(0,e.y*2.)).rgb)-luma(S(uv-vec2(0,e.y*2.)).rgb),v=l*p_lines,d=abs(fract(v)-.5),w=length(vec2(gx,gy))*.25*p_lines*p_width+1e-4,a=(1.-smoothstep(w*.6,w,d))*smoothstep(.002,.02,w);if(p_dash>.5)a*=step(.5,fract((uv.x+uv.y)*R.x/26.-T));vec4 c=S(uv);o=vec4(c.rgb*p_keep*(1.-a)+p_color*a,max(c.a*max(p_keep,.001),a));` }],
    paint: ['Oil paint', { p: { size: ['Brush', 1, 10, 4] }, f: `vec3 m[4];float v[4];for(int k=0;k<4;k++){vec2 s=vec2(k%2==0?-1.:1.,k<2?-1.:1.);vec3 a=vec3(0),b=vec3(0);for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec3 q=S(uv+vec2(x,y)*s*p_size/R).rgb;a+=q;b+=q*q;}a/=16.;m[k]=a;b=abs(b/16.-a*a);v[k]=b.r+b.g+b.b;}vec3 c=m[0];float t=v[0];for(int k=1;k<4;k++)if(v[k]<t){t=v[k];c=m[k];}float a=S(uv).a;o=vec4(min(c,a),a);` }],
    toon: ['Cartoon', { p: { levels: ['Levels', 2, 12, 5], line: ['Lines', 0, 8, 3], width: ['Line width', 1, 8, 2] }, f: `vec4 c=S(uv);vec3 h=hsv(c.a>0.?c.rgb/c.a:vec3(0));h.z=(floor(h.z*p_levels)+.5)/p_levels;h.y=min(h.y*1.35,1.);vec3 k=rgb(h)*(1.-smoothstep(.12,.3,edge(uv,p_width)*p_line*.5));o=vec4(k*c.a,c.a);` }],
    cmyk: ['Newsprint', { p: { size: ['Dot size', 4, 40, 9] }, f: `float a=S(uv).a;vec3 k=vec3(1);for(int i=0;i<3;i++){mat2 m=rot(15.+float(i)*30.);vec2 g=m*(uv*R)/p_size,h=floor(g)+.5;vec3 c=S(transpose(m)*h*p_size/R).rgb;float v=i==0?c.r:i==1?c.g:c.b,d=smoothstep(-.09,.09,length(g-h)-sqrt(1.-v)*.7);if(i==0)k.r*=d;else if(i==1)k.g*=d;else k.b*=d;}o=vec4(k*a,a);` }],
    hatch: ['Crosshatch', { p: { size: ['Spacing', 3, 40, 9], paper: ['Paper', '#f2ead8'], ink: ['Ink', '#2a2320'] }, f: `vec4 c=S(uv);float l=c.a>0.?luma(c.rgb)/c.a:1.,k=0.;for(int i=0;i<4;i++){vec2 q=rot(float(i)*47.+20.)*(uv*R);k=max(k,step(l,.8-float(i)*.19)*(1.-smoothstep(.12,.26,abs(fract(q.x/p_size+noise(q/30.)*.15)-.5))));}o=vec4(mix(p_paper,p_ink,k)*c.a,c.a);` }],
    mosaicglass: ['Stained glass', { p: { size: ['Piece size', 10, 200, 46], line: ['Lead', 0, 1, .35], color: ['Lead color', '#15110d'] }, f: `vec2 g=uv*R/p_size,b=floor(g),m=g;float d1=9.,d2=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=b+vec2(x,y),q=c+vec2(rnd(c),rnd(c+17.));float d=length(g-q);if(d<d1){d2=d1;d1=d;m=q;}else if(d<d2)d2=d;}vec4 c=S(m*p_size/R);float a=S(uv).a,e=smoothstep(0.,.02+p_line*.25,d2-d1);o=vec4(mix(p_color,min(c.rgb*1.15,1.),e)*a,a);` }],
    ascii: ['Text blocks', { p: { size: ['Size', 8, 60, 16], color: ['Color', '#8dffb0'], tint: ['Use color', 0, 1, 1] }, f: `vec2 g=uv*R/p_size,b=floor(g),f=floor(fract(g)*vec2(5.,6.));vec4 c=S((b+.5)*p_size/R);float l=luma(c.rgb),k=step(rnd(f*3.1+floor(l*7.)*19.),l*1.05)*step(.5,f.x+.5)*step(f.x,3.5)*step(.5,f.y);float a=S(uv).a;o=vec4(mix(c.rgb*1.4,p_color,p_tint)*k*a,a);` }],
    round: ['Rounded frame', { p: { radius: ['Corners', 0, 500, 70], inset: ['Inset', 0, 400, 40], line: ['Border', 0, 60, 0], color: ['Border color', '#f5eee5'] }, f: `vec2 h=R*.5-p_inset,d=abs((uv-.5)*R)-h+p_radius;float s=length(max(d,0.))+min(max(d.x,d.y),0.)-p_radius;vec4 c=S(uv)*smoothstep(.75,-.75,s);float l=p_line>0.?smoothstep(.75,-.75,abs(s+p_line*.5)-p_line*.5):0.;o=mix(c,vec4(p_color,1),l);` }],
    longshade: ['Long shadow', { p: { length: ['Length', 0, 500, 160], angle: angle(-45), color: ['Color', '#000000'], amount: ['Opacity', 0, 1, .5] }, f: `vec2 d=rot(p_angle)*vec2(-p_length,0)/R/48.;float a=0.;for(int i=1;i<=48;i++)a=max(a,S(uv+d*float(i)).a*(1.-float(i)/60.));a*=p_amount;vec4 c=S(uv);o=c+vec4(p_color*a,a)*(1.-c.a);` }],
    trail: ['Offset copies', { p: { count: ['Copies', 1, 12, 5], dist: ['Distance', 0, 300, 45], angle: angle(), fade: ['Fade', 0, 1, .7], hue: ['Color shift', 0, 1, 0] }, f: `vec4 c=vec4(0);for(int i=12;i>=0;i--){float f=float(i);if(f>p_count)continue;vec4 q=S(uv-rot(p_angle)*vec2(p_dist*f,0)/R)*pow(p_fade,f);if(p_hue>0.&&q.a>0.&&i>0){vec3 h=hsv(q.rgb/q.a);h.x=fract(h.x+f*p_hue*.12);h.y=max(h.y,p_hue*.6);q.rgb=rgb(h)*q.a;}c=q+c*(1.-q.a);}o=c;` }],
  },
  Key: {
    chroma: ['Green screen', { p: { color: ['Screen color', '#00d146'], range: ['Range', 0, 1, .3], soft: ['Softness', 0, 1, .12], spill: ['Remove spill', 0, 1, .7] }, f: `vec4 c=S(uv);vec3 k=c.a>0.?c.rgb/c.a:vec3(0);vec2 d=chro(k)-chro(p_color);float a=smoothstep(p_range*.7,p_range*.7+p_soft+.001,length(d));vec3 n=normalize(p_color-luma(p_color)+1e-4);k-=n*max(dot(k-luma(k),n),0.)*p_spill;o=vec4(clamp(k,0.,1.),1)*c.a*a;` }],
    lumakey: ['Brightness key', { p: { level: ['Level', 0, 1, .15], soft: ['Softness', 0, 1, .1], flip: ['Remove bright', 0, 1, 0] }, f: `vec4 c=S(uv);float l=c.a>0.?luma(c.rgb/c.a):0.,a=smoothstep(p_level-p_soft-.001,p_level+p_soft,l);o=c*(p_flip>.5?1.-a:a);` }],
  },
  Particles: {
    snow: ['Snowfall', particles(`for(int i=0;i<5;i++){float f=float(i);vec2 p=uv*a*(4.+f*2.5)*p_density+vec2(sin(T*.6+f)*.4,T*p_speed*(.6+f*.12));vec2 c0=floor(p),d=fract(p)-.5-(vec2(rnd(c0+f),rnd(c0-f))-.5)*.6;g+=smoothstep(.12*p_size,.02*p_size,length(d))*(1.-f*.14)*step(.35,rnd(c0+3.*f));}`, { density: ['Density', .3, 4, 1], size: ['Size', .2, 3, 1], speed: spd(1), color: ['Color', '#ffffff'], solid: ['Solid', 0, 1, .8] })],
    rain: ['Rain', particles(`for(int i=0;i<4;i++){float f=float(i);vec2 p=uv*a*vec2(28.+f*14.,2.5+f)*p_density;p.x+=uv.y*p_wind*4.;p.y+=T*p_speed*(5.+f)+rnd(vec2(floor(p.x),f))*9.;vec2 c0=floor(p),d=fract(p);g+=smoothstep(.12*p_size,0.,abs(d.x-.5))*smoothstep(0.,.5,d.y)*smoothstep(.7,.5,d.y)*step(.55,rnd(c0+f))*.55;}`, { density: ['Density', .3, 3, 1], size: ['Width', .2, 3, 1], speed: spd(1), wind: ['Wind', -2, 2, .3], color: ['Color', '#cfe2ff'], solid: ['Solid', 0, 1, .2] })],
    sparks: ['Rising embers', particles(`for(int i=0;i<5;i++){float f=float(i);vec2 p=uv*a*(5.+f*2.)*p_density+vec2(sin(uv.y*6.+T+f*2.)*.35,-T*p_speed*(.9+f*.2));vec2 c0=floor(p),d=fract(p)-.5-(vec2(rnd(c0+f),rnd(c0-f))-.5)*.7;float r=rnd(c0+f*5.);g+=.0035*p_size/(dot(d,d)+.002)*step(.6,r)*(.5+.5*sin(T*8.*r+r*40.))*smoothstep(1.1,.2,uv.y);}`, { density: ['Density', .3, 4, 1], size: ['Size', .2, 4, 1], speed: spd(1), color: ['Color', '#ff9a3d'], solid: ['Solid', 0, 1, 0] })],
    bokeh: ['Bokeh lights', particles(`for(int i=0;i<4;i++){float f=float(i);vec2 p=uv*a*(2.+f)*p_density+vec2(T*p_speed*.08*(f+1.),T*p_speed*.05);vec2 c0=floor(p),d=fract(p)-.5-(vec2(rnd(c0+f),rnd(c0-f))-.5)*.4;float r=.12+.16*rnd(c0+9.);r*=p_size;float l=length(d);g+=(smoothstep(r,r-.03,l)*.35+smoothstep(.03,0.,abs(l-r+.02))*.25)*step(.5,rnd(c0+f*2.))*(.6+.4*sin(T+rnd(c0)*6.));}`, { density: ['Density', .3, 4, 1], size: ['Size', .2, 1.6, 1], speed: spd(1), color: ['Color', '#ffd59a'], solid: ['Solid', 0, 1, 0] })],
    confetti: ['Confetti', { p: { density: ['Density', .3, 3, 1], size: ['Size', .3, 3, 1], speed: spd(1), solid: ['Colorfulness', 0, 1, .8] }, f: `vec4 c=S(uv);vec2 a=vec2(R.x/R.y,1.);for(int i=0;i<4;i++){float f=float(i);vec2 p=uv*a*(5.+f*2.)*p_density+vec2(sin(T*1.3+f*2.)*.3,T*p_speed*(.9+f*.25)),b=floor(p);float r=rnd(b+f*7.);if(r<.45)continue;vec2 d=fract(p)-.5-(vec2(rnd(b+f),rnd(b-f))-.5)*.5;d=rot(T*200.*(r-.5)+r*360.)*d;d.y/=.25+.75*abs(sin(T*4.*r+r*20.));float k=step(abs(d.x),.07*p_size)*step(abs(d.y),.04*p_size);c=mix(c,vec4(rgb(vec3(fract(r*13.7),p_solid,1.)),1),k);}o=c;` }],
    fog: ['Drifting fog', particles(`vec2 q=uv*a*2.2*p_density;float n=0.,w=.55;for(int i=0;i<5;i++){n+=noise(q+vec2(T*p_speed*.25,T*p_speed*.05*float(i)))*w;q=q*2.03+7.1;w*=.5;}g=smoothstep(.35,.95,n)*p_size;`, { density: ['Detail', .3, 4, 1], size: ['Amount', 0, 2, .9], speed: spd(1), color: ['Color', '#dfe6ea'], solid: ['Solid', 0, 1, 1] })],
    stars: ['Star field', particles(`for(int i=0;i<4;i++){float f=float(i),z=fract(f/4.+T*p_speed*.08);vec2 p=(uv-.5)*a*mix(26.,2.,z)*p_density+f*17.,b=floor(p),d=fract(p)-.5-(vec2(rnd(b),rnd(b+5.))-.5)*.7;g+=smoothstep(.09*p_size,0.,length(d))*step(.72,rnd(b+f))*sin(z*3.1416);}`, { density: ['Density', .3, 3, 1], size: ['Size', .3, 4, 1], speed: spd(1), color: ['Color', '#ffffff'], solid: ['Solid', 0, 1, 0] })],
    bolts: ['Lightning', particles(`for(int i=0;i<3;i++){float f=float(i),n=floor(T*p_speed*5.+f*.37);if(rnd(vec2(n,f))<.45)continue;float x=rnd(vec2(n,f+3.))*a.x,w=0.,k=.18;for(int j=0;j<5;j++){w+=(noise(vec2(uv.y*(3.+float(j*j)*3.),n*9.+f*30.+float(j)))-.5)*k*2.;k*=.55;}float d=abs(uv.x*a.x-x-w);g+=.0022*p_size/(d+.0008)*fract(1.-T*p_speed*5.);}`, { size: ['Size', .3, 5, 1.2], speed: spd(1), color: ['Color', '#b9d4ff'], solid: ['Solid', 0, 1, 0] })],
    flare: ['Lens flare', particles(`vec2 l=(vec2(p_cx,1.-p_cy)-.5)*a,p=(uv-.5)*a;float d=length(p-l);g=.012*p_size/(d*d+.012)+.16*p_size*exp(-abs(p.y-l.y)*60.)*exp(-abs(p.x-l.x)*2.2);for(int i=1;i<6;i++){float f=float(i),r=.03+.025*rnd(vec2(f,2.));g+=smoothstep(r,r*.7,length(p+l*(f*.42-.6)))*.09*p_size;}`, { size: ['Size', 0, 4, 1], cx: ['Center X', 0, 1, .25], cy: ['Center Y', 0, 1, .25], color: ['Color', '#ffd9a8'], solid: ['Solid', 0, 1, 0] })],
    pulse: ['Radio rings', particles(`float d=length((uv-vec2(p_cx,1.-p_cy))*a),f=fract(d*p_count-T*p_speed);g=smoothstep(p_size*.3,0.,abs(f-.5))*(1.-smoothstep(.2,1.1,d));`, { count: ['Rings', 1, 20, 5], size: ['Width', .02, 1, .25], speed: spd(1), cx, cy, color: ['Color', '#ff5a4e'], solid: ['Solid', 0, 1, .4] })],
  },
  Transition: {
    dissolve: ['Grain dissolve', { p: { amount: prog, size: ['Size', 1, 200, 40] }, f: `float n=noise(uv*R/p_size)*.7+rnd(floor(uv*R/2.))*.3;o=S(uv)*smoothstep(n-.03,n+.03,p_amount*1.06-.03);` }],
    wipe: ['Wipe', { p: { amount: prog, angle: angle(), soft: ['Softness', 0, 1, .05] }, f: `vec2 n=rot(p_angle)*vec2(1,0);float d=dot(uv-.5,n)/(abs(n.x)+abs(n.y))+.5;o=S(uv)*smoothstep(0.,1.,(p_amount*(1.+p_soft+.002)-d)/(p_soft+.002));` }],
    iris: ['Iris', { p: { amount: prog, soft: ['Softness', 0, 1, .05], cx, cy }, f: `vec2 m=vec2(p_cx,1.-p_cy);float d=length((uv-m)*R)/length(R*(.5+abs(m-.5)));o=S(uv)*smoothstep(0.,1.,(p_amount*(1.+p_soft+.002)-d)/(p_soft+.002));` }],
    blinds: ['Blinds', { p: { amount: prog, count: ['Slats', 2, 60, 12], angle: angle(90) }, f: `vec2 n=rot(p_angle)*vec2(1,0);float d=fract(dot(uv,n)*p_count);o=S(uv)*step(d,p_amount)*step(.0001,p_amount);` }],
    clockw: ['Clock wipe', { p: { amount: prog, soft: ['Softness', 0, .5, .02], angle: angle() }, f: `float a=fract(atan((uv.x-.5)*R.x,(uv.y-.5)*R.y)/6.2832-p_angle/360.);o=S(uv)*(p_amount>=1.?1.:smoothstep(0.,p_soft+.001,p_amount*(1.+p_soft)-a));` }],
    burn: ['Burn away', { p: { amount: prog, size: ['Size', 20, 600, 190], color: ['Edge color', '#ff7a2a'] }, f: `float n=noise(uv*R/p_size)*.65+noise(uv*R/p_size*3.1)*.25+noise(uv*R/p_size*9.)*.1,k=p_amount*1.25-.12-n;vec4 c=S(uv);float e=smoothstep(.1,0.,k)*step(0.,k);o=vec4(mix(c.rgb*smoothstep(0.,.05,k),p_color*1.4,e*.85)*c.a,c.a)*step(0.,k);o.rgb=min(o.rgb,o.a);` }],
    push: ['Slide away', { p: { amount: ['Moved', 0, 1, .5], angle: angle(), blur: ['Streak', 0, 1, .3] }, f: `vec2 d=rot(p_angle)*vec2(1,0),q=uv-d*p_amount*1.45;vec4 s=vec4(0);for(int i=0;i<16;i++)s+=S(q-d*(float(i)/16.-.5)*p_blur*sin(p_amount*3.1416)*.5);o=s/16.;` }],
    melt: ['Melt down', { p: { amount: ['Melted', 0, 1, .4], size: ['Strip width', 4, 200, 26] }, f: `float x=floor(uv.x*R.x/p_size),d=max(0.,p_amount*2.2-noise(vec2(x*.35,3.))*.9-rnd(vec2(x,1.))*.2);o=S(uv+vec2(0,d*d*.9));` }],
    mosaic: ['Mosaic reveal', { p: { amount: prog, size: ['Block size', 8, 400, 110] }, f: `float r=rnd(floor(uv*R/p_size));o=S(uv)*step(r+.0001,p_amount*1.001);` }],
  },
};

export const CATEGORIES = Object.fromEntries(Object.entries(F).map(([c, e]) => [c, Object.keys(e)]));
export const EFFECTS = {};
for (const [cat, e] of Object.entries(F)) for (const [id, [name, d]] of Object.entries(e)) EFFECTS[id] = { name, cat, passes: 1, ...d };

export const isColor = d => typeof d[1] === 'string';
export const newFx = (type, over = {}) => ({
  id: Math.random().toString(36).slice(2, 10), type, on: true,
  p: { ...Object.fromEntries(Object.entries(EFFECTS[type].p).map(([n, d]) => [n, isColor(d) ? d[1] : d[3]])), ...over },
});

export function fragment(type) {
  const e = EFFECTS[type];
  return `#version 300 es
precision highp float;
in vec2 uv;out vec4 o;
uniform sampler2D uTex,uOrig;uniform vec2 R;uniform float T,pass;
${Object.entries(e.p).map(([n, d]) => `uniform ${isColor(d) ? 'vec3' : 'float'} p_${n};`).join('')}
float box(vec2 p){return step(0.,p.x)*step(0.,p.y)*step(p.x,1.)*step(p.y,1.);}
vec4 S(vec2 p){return texture(uTex,p)*box(p);}
vec4 O(vec2 p){return texture(uOrig,p)*box(p);}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec2 chro(vec3 c){return vec2(dot(c,vec3(-.169,-.331,.5)),dot(c,vec3(.5,-.419,-.081)));}
float rnd(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);}
mat2 rot(float d){float a=d/57.29578;return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 hsv(vec3 c){float m=max(c.r,max(c.g,c.b)),d=m-min(c.r,min(c.g,c.b)),h=0.;if(d>1e-5)h=m==c.r?(c.g-c.b)/d:m==c.g?2.+(c.b-c.r)/d:4.+(c.r-c.g)/d;return vec3(fract(h/6.),m>0.?d/m:0.,m);}
vec3 rgb(vec3 c){return c.z*mix(vec3(1),clamp(abs(fract(c.x+vec3(0,2,1)/3.)*6.-3.)-1.,0.,1.),c.y);}
vec4 blur(vec2 d,float r){vec4 s=vec4(0);float w=0.;for(int i=-16;i<=16;i++){float k=float(i)/16.,g=exp(-3.*k*k);s+=S(uv+d*k*r/R)*g;w+=g;}return s/w;}
float edge(vec2 p,float w){vec2 d=w/R;float a=luma(S(p+vec2(d.x,0)).rgb)-luma(S(p-vec2(d.x,0)).rgb),b=luma(S(p+vec2(0,d.y)).rgb)-luma(S(p-vec2(0,d.y)).rgb);return length(vec2(a,b));}
void main(){${e.f}}`;
}

// Presets. {s:[[seconds, value, ease?], ...]} is animated from the layer start; negative seconds count from its end.
const s = (...k) => ({ s: k }), out = [0, .6, .2, 1], inn = [.7, 0, 1, .5];
export const PRESETS = [
  ['Warm evening', 'Looks', [['temp', { warm: .55 }], ['matte', { lift: .25 }], ['vignette', { amount: .45 }]]],
  ['Cold morning', 'Looks', [['temp', { warm: -.5 }], ['basic', { contrast: 1.15, sat: .8, bright: .02 }]]],
  ['Night market', 'Looks', [['duo', { dark: '#0b1d3a', light: '#ff9e6b', amount: .45 }], ['ember', { amount: 1, radius: 60 }], ['grain', { amount: .15 }]]],
  ['Old cinema', 'Looks', [['mono', {}], ['grain', { amount: .35 }], ['vignette', { amount: .8 }], ['shake', { amount: 6, twist: .5, speed: 12, zoom: 1.02 }]]],
  ['Home tape', 'Looks', [['tape', { amount: .7 }], ['basic', { contrast: .95, sat: 1.25, bright: .03 }], ['lines', { amount: .15 }]]],
  ['Dream haze', 'Looks', [['glow', { amount: 1.4, radius: 90, threshold: .35 }], ['matte', { lift: .3 }], ['leak', { amount: .35 }]]],
  ['Comic page', 'Looks', [['poster', { levels: 5 }], ['dots', { size: 9 }]]],
  ['Clean pop', 'Looks', [['vibrance', { amount: .9 }], ['basic', { contrast: 1.18, sat: 1.05, bright: .01 }], ['sharpen', { amount: .6 }]]],
  ['Impact hit', 'Motion', [['shake', { amount: s([0, 160, out], [.5, 0]), twist: s([0, 14, out], [.5, 0]), speed: 24, zoom: s([0, 1.25, out], [.5, 1]) }], ['split', { amount: s([0, 60, out], [.4, 0]) }], ['flash', { amount: s([0, .8, out], [.25, 0]) }]]],
  ['Rush in', 'Motion', [['zoomblur', { amount: s([0, .8, out], [.5, 0]) }], ['punch', { zoom: s([0, 2.6, out], [.5, 1]) }]]],
  ['Spin in', 'Motion', [['spinblur', { amount: s([0, 70, out], [.6, 0]) }]], { rot: s([0, -180, out], [.6, 0]), scale: s([0, .4, out], [.6, 1]) }],
  ['Whip in', 'Motion', [['dirblur', { length: s([0, 400, out], [.4, 0]) }]], { x: s([0, -1200, out], [.4, 0]) }],
  ['Whip out', 'Motion', [['dirblur', { length: s([-.4, 0, inn], [0, 400]) }]], { x: s([-.4, 0, inn], [0, 1200]) }],
  ['Slow push', 'Motion', [], { scale: s([0, 1, 'lin'], [-0.001, 1.2]) }],
  ['Heart throb', 'Motion', [['punch', { zoom: s([0, 1], [.12, 1.12], [.3, 1], [.42, 1.12], [.8, 1]) }]]],
  ['Drop & settle', 'Motion', [], { y: s([0, -1400, [.3, 0, .3, 1.35]], [.7, 0]) }],
  ['Fade in & out', 'Fades', [], { opacity: s([0, 0], [.6, 1], [-.6, 1], [0, 0]) }],
  ['Grain in', 'Fades', [['dissolve', { amount: s([0, 0], [.8, 1]) }]]],
  ['Wipe in', 'Fades', [['wipe', { amount: s([0, 0], [.7, 1]) }]]],
  ['Iris close', 'Fades', [['iris', { amount: s([-.8, 1], [0, 0, 'end']) }]]],
  ['Mosaic in', 'Fades', [['mosaic', { amount: s([0, 0], [.7, 1]) }]]],
  ['Burn out', 'Fades', [['burn', { amount: s([-.9, 1], [0, 0]) }]]],
  ['Shatter out', 'Fades', [['shatter', { amount: s([-.8, 0, inn], [0, 1]) }]]],
  ['Clock in', 'Fades', [['clockw', { amount: s([0, 0], [.8, 1]) }]]],
  ['Melt out', 'Fades', [['melt', { amount: s([-.9, 0, inn], [0, 1]) }]]],
  ['Shine across', 'Motion', [['sweep', { pos: s([0, -.4], [.9, 1.4]) }]]],
  ['Tilt reveal', 'Motion', [], { ry: s([0, -80, out], [.8, 0]), opacity: s([0, 0], [.3, 1]) }],
  ['Floating', 'Motion', [], { y: s([0, 0], [.6, -24], [1.2, 0], [1.8, -24], [2.4, 0]), rot: s([0, -2], [1.2, 2], [2.4, -2]) }],
  ['Teal & amber', 'Looks', [['wheels', { low: '#5a8c98', highs: '#a8875a', amount: 1.1 }], ['tone', { shadows: .15, high: .25 }]]],
  ['Storybook', 'Looks', [['paint', { size: 4 }], ['vibrance', { amount: .6 }], ['vignette', { amount: .35 }]]],
  ['Graphic novel', 'Looks', [['toon', { levels: 4 }], ['cmyk', { size: 7 }]]],
  ['Found footage', 'Looks', [['damage', { amount: .8 }], ['matte', { lift: .3 }], ['temp', { warm: .3 }]]],
  ['Soft portrait', 'Looks', [['smooth', { amount: .6 }], ['focus', { radius: 24, size: .32 }], ['tone', { shadows: .2, high: .15 }]]],
  ['Broken cable', 'Glitch', [['static_', { amount: s([0, 1, out], [.5, .12]) }], ['interlace', { amount: s([0, 70, out], [.5, 0]) }]]],
  ['Smear hit', 'Glitch', [['smear', { length: s([0, 700, out], [.6, 0]) }], ['split', { amount: s([0, 40, out], [.5, 0]) }]]],
  ['Lost signal', 'Glitch', [['glitch', { amount: .7 }], ['blocks', { amount: .35 }], ['lines', { amount: .3 }]]],
  ['Glitch in', 'Glitch', [['glitch', { amount: s([0, 1, out], [.6, 0]) }], ['split', { amount: s([0, 80, out], [.6, 0]) }]]],
  ['Neon ghost', 'Glitch', [['neon', { keep: .15 }], ['glow', { amount: 1.6, radius: 50, threshold: .3 }], ['split', { amount: 10 }]]],
];
export const PROP_FACTOR = new Set(['scale', 'opacity']); // these preset values multiply the layer's current value

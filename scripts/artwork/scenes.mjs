// © 2026 Rizabal & Asociados. Original geometry and materials; see docs/artwork/LICENCIA.md.
// No imported models or texture images.
import * as T from 'three';

const W = 1600, H = 900;
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.4;
document.body.append(renderer.domElement);

function texture(kind) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(256, 256);
    let seed = 1729;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const noise = (seed / 4294967296 - .5);
        const grain = kind === 'wood' ? Math.sin(x * .18 + Math.sin(y * .022) * 4) * 18 + Math.sin(x * .8 + y * .01) * 5 : 0;
        const v = 195 + noise * (kind === 'wood' ? 12 : 35) + grain;
        const i = (y * 256 + x) * 4;
        pixels.data[i] = v; pixels.data[i + 1] = v; pixels.data[i + 2] = v; pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const tex = new T.CanvasTexture(canvas); tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(kind === 'wood' ? 2 : 4, kind === 'wood' ? 1 : 4);
    return tex;
}
const mineral = texture('concrete'), woodgrain = texture('wood');
const materials = {
    concrete: new T.MeshStandardMaterial({ color: 0xc8d0d5, map: mineral, bumpMap: mineral, bumpScale: .018, roughness: .84 }),
    cut: new T.MeshStandardMaterial({ color: 0xe1e6e9, roughness: .7 }),
    bar: new T.MeshStandardMaterial({ color: 0xca7547, metalness: .62, roughness: .32 }),
    steel: new T.MeshStandardMaterial({ color: 0x6f91ae, metalness: .78, roughness: .27 }),
    blue: new T.MeshStandardMaterial({ color: 0x237eaf, metalness: .35, roughness: .36 }),
    soil: new T.MeshStandardMaterial({ color: 0x88745f, map: mineral, bumpMap: mineral, bumpScale: .05, roughness: 1 }),
    brick: new T.MeshStandardMaterial({ color: 0xaa6149, map: mineral, roughness: .9 }),
    wood: new T.MeshStandardMaterial({ color: 0xbd9259, map: woodgrain, bumpMap: woodgrain, bumpScale: .014, roughness: .6 }),
    load: new T.MeshStandardMaterial({ color: 0x59c4de, emissive: 0x103c51, metalness: .2, roughness: .4 }),
    amber: new T.MeshStandardMaterial({ color: 0xe3b66e, metalness: .35, roughness: .4 }),
};
let model;
function mesh(geometry, material, position = [0, 0, 0], parent = model) {
    const object = new T.Mesh(geometry, typeof material === 'string' ? materials[material] : material);
    object.position.set(...position); object.castShadow = true; object.receiveShadow = true; parent.add(object); return object;
}
const box = (x, y, z, px, py, pz, mat = 'concrete', parent = model) => mesh(new T.BoxGeometry(x, y, z), mat, [px, py, pz], parent);
function rod(a, b, radius = .035, mat = 'bar', parent = model, ribs = false) {
    const start = new T.Vector3(...a), end = new T.Vector3(...b), delta = end.clone().sub(start);
    const length = delta.length(), center = start.clone().add(end).multiplyScalar(.5);
    const object = mesh(new T.CylinderGeometry(radius, radius, length, 12), mat, center.toArray(), parent);
    object.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
    if (ribs) for (let d = .12; d < length; d += .15) {
        const rib = mesh(new T.TorusGeometry(radius * 1.12, radius * .16, 4, 12), mat, start.clone().addScaledVector(delta, d).toArray(), parent);
        rib.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), delta);
    }
    return object;
}
function tube(points, radius = .025, mat = 'bar', closed = false, parent = model) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), closed, 'centripetal', .1);
    return mesh(new T.TubeGeometry(curve, Math.max(32, points.length * 8), radius, 8, closed), mat, [0, 0, 0], parent);
}
function arrow(a, b, mat = 'load', parent = model) {
    const from = new T.Vector3(...a), to = new T.Vector3(...b), direction = to.clone().sub(from).normalize();
    rod(a, to.clone().addScaledVector(direction, -.18).toArray(), .022, mat, parent);
    const tip = mesh(new T.ConeGeometry(.09, .25, 16), mat, to.clone().addScaledVector(direction, -.12).toArray(), parent);
    tip.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction);
}
function ring(x, y, z, width, height, plane = 'yz') {
    const a = width / 2, b = height / 2, r = .07;
    const coords = [[-a+r,-b], [a-r,-b], [a,-b+r], [a,b-r], [a-r,b], [-a+r,b], [-a,b-r], [-a,-b+r]];
    tube(coords.map(([p,q]) => plane === 'yz' ? [x,y+q,z+p] : plane === 'xy' ? [x+p,y+q,z] : [x+p,y,z+q]), .024, 'bar', true);
}
function gridBars(width, depth, y, cx = 0, cz = 0, step = .3) {
    for (let z = -depth/2; z <= depth/2+.01; z += step) rod([cx-width/2,y,cz+z],[cx+width/2,y,cz+z],.022);
    for (let x = -width/2; x <= width/2+.01; x += step) rod([cx+x,y+.05,cz-depth/2],[cx+x,y+.05,cz+depth/2],.022);
}
function support(x, y, z = 0) {
    const s = mesh(new T.ConeGeometry(.25, .35, 3), 'steel', [x,y,z]); s.rotation.y = Math.PI / 2;
    box(.75,.08,.95,x,y-.21,z,'steel');
}
function beam(variant) {
    const len = variant === 'joist' ? 6.5 : 6, depth = variant === 'joist' ? .65 : 1.05;
    if (variant === 'sizing') {
        for (const [i,d] of [.55,.85,1.2].entries()) {
            box(5,d,.6,0,1+d/2,(i-1)*1.3); support(-2.3,.8,(i-1)*1.3); support(2.3,.8,(i-1)*1.3);
            for (let x=-2;x<=2;x+=1) arrow([x,2.9,(i-1)*1.3],[x,1+d+.12,(i-1)*1.3]);
        }
        return;
    }
    if (variant === 't-section') {
        box(len,.23,2.1,0,2,0); box(len*.7,.85,.65,-len*.15,1.48,0);
    } else box(len*.68,depth,.95,-len*.16,1.7,0);
    for (const y of [1.7-depth*.33,1.7+depth*.33]) for (const z of [-.3,.3]) rod([-len/2+.1,y,z],[len/2-.1,y,z],.04,'bar',model,true);
    for (let x=-len/2+.2;x<len/2;x+=.28) ring(x,1.7,0,.7,depth*.78);
    if (variant === 'continuous') {
        support(-2.7,.85); support(0,.85); support(2.7,.85);
        for (const z of [-.18,.18]) tube([[-1,2.03,z],[-.5,2.1,z],[.5,2.1,z],[1,2.03,z]],.035);
    } else {support(-2.6,1.7-depth/2-.18);support(2.6,1.7-depth/2-.18);}
    for (let x=-2.5;x<=2.5;x+=1) arrow([x,3.15,0],[x,2.3,0]);
    if (variant === 'verification') {
        const pts=[];for(let i=0;i<=40;i++){const x=-2.6+i*5.2/40;pts.push([x,.25+.4*(1-(x/2.6)**2),.05]);}tube(pts,.03,'load');
    }
    if (variant === 'simple') box(1.25,.12,1.25,3.5,1.15,0,'blue');
}
function column(variant) {
    const boundary = variant === 'boundary', width = boundary ? 1.8 : 1.1;
    box(width,.4,1.5,0,.2,0); box(width,.1,1.5,0,.44,0,'cut');
    if (variant === 'concrete') box(width,2.1,1.1,-.01,1.5,-.15);
    for (const x of [-width*.35,0,width*.35]) for (const z of [-.38,.38]) rod([x,.4,z],[x,4.2,z],.045,'bar',model,true);
    for(let y=.6;y<=4.1;y+=.24) ring(0,y,0,width*.84,.84,'xz');
    arrow([0,5.1,0],[0,4.35,0]);
}
function slab(variant) {
    const cantilever = variant === 'cantilever', solid = variant === 'solid';
    const width = 5.8, depth = 3.5;
    if (cantilever) {
        box(.55,2.7,depth,-2.7,1.35,0);box(width,.3,depth,0,2.5,0);
        gridBars(width-.15,depth-.2,2.68);
        for(let z=-1.4;z<=1.4;z+=.7)arrow([2.25,3.7,z],[2.25,2.85,z]);return;
    }
    if (solid) {box(width,.34,depth*.6,0,1.65,-depth*.2);gridBars(width-.2,depth-.2,1.52);gridBars(width-.2,depth-.2,1.8);}
    else {
        for(let z=-1.45;z<=1.5;z+=.72){
            box(width*.7,.38,.16,-width*.15,1.45,z);
            for(const dz of [-.04,.04])rod([-2.8,1.28,z+dz],[2.8,1.28,z+dz],.025,'bar',model,true);
            for(let x=-2.5;x<=1.2;x+=.7)box(.6,.32,.5,x,1.46,z+.35,'brick');
        }
        box(width,.13,depth*.58,0,1.72,-depth*.21);
        gridBars(width-.2,depth-.2,1.77,0,0,.6);
    }
    box(.25,1.15,depth,-2.7,.7,0);box(.25,1.15,depth,2.7,.7,0);
    if(variant==='cutaway')box(.16,.7,depth,-.4,1.45,0,'blue');
    if(variant==='joists')for(let x=-2;x<=2;x+=1)arrow([x,2.9,-.1],[x,1.95,-.1]);
}
function foundation(variant) {
    if(variant==='machine'){
        box(4.6,1,3,0,.55,0);box(3.5,.18,2.1,0,1.12,0,'steel');
        const motor=mesh(new T.CylinderGeometry(.63,.63,2,48),'steel',[0,1.92,0]);motor.rotation.z=Math.PI/2;
        for(let x=-.8;x<=.8;x+=.16){const fin=mesh(new T.CylinderGeometry(.69,.69,.035,40),'steel',[x,1.92,0]);fin.rotation.z=Math.PI/2;}
        for(const x of [-1.4,1.4])for(const z of [-.8,.8]){box(.3,.3,.3,x,1.34,z,'steel');rod([x,1,z],[x,1.65,z],.05,'steel');}
        arrow([-2,2.8,0],[-1,2.8,0]);arrow([2,2.8,0],[1,2.8,0]);return;
    }
    const paired=['group','combined','strap'].includes(variant), strip=variant==='strip';
    box(paired?7:4.7,.34,strip?2:4,0,.1,0,'soil');
    if(strip){box(6,.6,1.4,0,.55,0);box(6,1.8,.35,0,1.75,0,'brick');gridBars(5.8,1.2,.43);return;}
    const centers=paired?[-2,2]:[0];
    if(variant==='combined'){box(6.5,.6,2.7,0,.64,0);gridBars(6.2,2.5,.47);}
    for(const x of centers){
        const columnX=variant==='strap'&&x<0?x-.72:x;
        if(variant!=='combined') {box(2.65,.55,2.65,x,.64,-.3);gridBars(2.45,2.45,.48,x,0);}
        if(variant==='stepped')box(1.7,.4,1.7,x,1.1,0);
        box(.7,2.2,.7,columnX,1.9,-.15);
        for(const dx of [-.23,.23])for(const z of [-.23,.23]){
            tube([[columnX+dx,3.25,z],[columnX+dx,.64,z],[columnX+dx+.5,.56,z]],.032);
        }
        for(let y=1.1;y<=3.1;y+=.27)ring(columnX,y,0,.56,.56,'xz');
        arrow([columnX,4,0],[columnX,3.35,0]);
    }
    if(['strap','group'].includes(variant)){box(4,.7,.6,0,1.02,0);for(const z of [-.2,.2])rod([-2,1.28,z],[2,1.28,z],.04);}
}
function wall(variant) {
    if(variant==='retaining'){
        box(5.6,.45,3.2,0,.3,0);box(5.6,2.8,.32,0,1.9,-.35);
        box(5.6,2.2,1.1,0,1.55,-1.12,'soil');
        for(let x=-2.6;x<=2.6;x+=.32)tube([[x,3.2,-.12],[x,.58,-.12],[x,.58,1.3]],.025);
        for(let y=.8;y<=3.1;y+=.32)rod([-2.6,y,-.08],[2.6,y,-.08],.025);
        for(let y=1;y<3;y+=.65)arrow([1.7,y,-2.3],[1.7,y,-1.6]);return;
    }
    if(variant==='l-section'){
        box(4,.35,3.5,0,.2,0);box(3.8,2.9,.3,0,1.8,-1.3);box(.3,2.9,2.8,-1.75,1.8,0);
        for(let x=-1.5;x<1.8;x+=.3)rod([x,.4,-1.08],[x,3.5,-1.08],.025);
        for(let z=-1;z<1.3;z+=.3)rod([-1.53,.4,z],[-1.53,3.5,z],.025);return;
    }
    const n=variant==='fence'?2:1,width=variant==='fence'?6:4.6;
    box(width+.5,.4,1,0,.3,0);
    for(let row=0;row<9;row++)for(let col=0;col<Math.floor(width/.46);col++){
        const x=-width/2+.25+col*.46+(row%2)*.22;if(x<width/2-.18)box(.43,.22,.3,x,.66+row*.25,0,'brick');
    }
    for(let i=0;i<=n;i++)box(.3,2.7,.4,-width/2+i*width/n,1.67,0);
    box(width+.3,.26,.4,0,3.1,0);
}
function stairs(variant) {
    function flight(z,reverse=false){
        const parent=model,group=new T.Group();parent.add(group);model=group;
        const shape=new T.Shape();shape.moveTo(-2.8,.65);
        for(let i=0;i<8;i++){shape.lineTo(-2.8+i*.5,.65+i*.27);shape.lineTo(-2.3+i*.5,.65+i*.27);}
        shape.lineTo(2.4,2.54);shape.lineTo(2.4,2.27);shape.lineTo(1.2,2.27);shape.lineTo(-2.8,.38);shape.closePath();
        const stair=mesh(new T.ExtrudeGeometry(shape,{depth:1.6,bevelEnabled:false,steps:1}),'concrete',[0,0,-.8]);
        for(let j=-.6;j<=.6;j+=.3)tube([[-2.7,.47,j],[1.22,2.35,j],[2.3,2.35,j]],.028,'bar');
        for(let i=0;i<8;i++)rod([-2.6+i*.5,.54+i*.27,-.72],[-2.6+i*.5,.54+i*.27,.72],.025);
        box(.3,.38,1.5,-2.55,.19,0);
        box(.3,2.27,1.5,2.1,1.135,0);
        if(reverse){group.rotation.y=Math.PI;group.position.set(-.4,1.89,z);}else group.position.z=z;
        model=parent;
    }
    flight(variant==='double'?-.95:0);
    if(variant==='double'){flight(.95,true);box(1.2,.27,3.5,1.8,2.405,0);}
}
function frame(variant) {
    const levels=variant==='setback'?4:3, bay=1.8;
    for(let l=0;l<levels;l++){
        const count=variant==='setback'&&l>1?2:3;
        for(let i=0;i<count;i++)for(let j=0;j<2;j++){
            const x=(i-1)*bay,z=(j-.5)*bay;
            box(.2,1.25,.2,x,l*1.35+.8,z,variant==='cad'?'steel':'concrete');
            if(l===0&&variant==='predim')box(.85,.22,.85,x,.1,z);
        }
        for(let j=0;j<2;j++)box((count-1)*bay+.2,.2,.2,(count-3)*bay/2,(l+1)*1.35+.1,(j-.5)*bay,variant==='cad'?'blue':'concrete');
        for(let i=0;i<count;i++)box(.2,.2,bay,(i-1)*bay,(l+1)*1.35+.1,0,variant==='cad'?'blue':'concrete');
        if(variant!=='cad')box((count-1)*bay,.1,bay,(count-3)*bay/2,(l+1)*1.35+.22,0,variant==='quantity'?['blue','concrete','steel'][l%3]:'cut');
        if(variant==='loads'){arrow([-3,(l+1)*1.35,0],[-2,(l+1)*1.35,0]);for(let i=-1;i<=1;i++)arrow([i*bay,5.3,0],[i*bay,4.5,0]);}
    }
    if(variant==='cad')for(let l=1;l<=3;l++)for(let i=-1;i<=1;i++)for(const z of [-.9,.9])mesh(new T.SphereGeometry(.07,12,8),'amber',[i*bay,l*1.35+.1,z]);
}
function steel(variant) {
    const horizontal=variant==='tension', group=new T.Group();model.add(group);
    const saved=model;model=group;
    box(.96,3.6,.14,0,2.2,0,'steel');for(const x of [-.48,.48])box(.16,3.6,1.2,x,2.2,0,'steel');
    for(const y of [.35,4.1]){
        box(1.7,.16,1.6,0,y,0,'steel');
        for(const x of [-.65,.65])for(const z of [-.55,.55]){rod([x,y-.22,z],[x,y+.2,z],.055,'steel');mesh(new T.CylinderGeometry(.095,.095,.09,6),'amber',[x,y+.15,z]);}
    }
    if(variant!=='tension')box(2.2,.4,2.1,0,.05,0);
    if(!horizontal)arrow([0,5,0],[0,4.3,0]);
    if(variant==='compression'){
        const points=[];for(let i=0;i<=30;i++){const y=.4+i*3.6/30;points.push([.85+Math.sin(i/30*Math.PI)*.35,y,.15]);}tube(points,.025,'load');
    }
    if(horizontal){group.rotation.z=Math.PI/2;group.position.set(2.2,2.2,0);}
    model=saved;
    if(horizontal){arrow([-2.5,2.2,0],[-3.5,2.2,0]);arrow([2.5,2.2,0],[3.5,2.2,0]);}
}
function timber(variant) {
    if(variant==='frame'){
        for(const x of [-2.1,2.1])box(.35,2.8,.4,x,1.4,0,'wood');
        box(4.8,.45,.45,0,3,0,'wood');rod([-1.9,2,0],[-.9,2.8,0],.09,'wood');rod([1.9,2,0],[.9,2.8,0],.09,'wood');
        for(const x of [-2.1,2.1]){box(.5,.65,.04,x,2.9,.25,'steel');for(const y of [2.7,3.1])rod([x,y,-.3],[x,y,.32],.05,'steel');}return;
    }
    if(variant==='purlins'){
        for(const x of [-2,2])box(.26,.45,3.6,x,1.5,0,'wood');
        for(let z=-1.5;z<=1.5;z+=.75){box(5.5,.3,.16,0,1.88,z,'wood');arrow([0,2.8,z],[0,2.1,z]);}return;
    }
    const vertical=variant==='compression', bending=variant.includes('bending');
    if(vertical){box(.75,3.8,.75,0,2.1,0,'wood');for(const y of [.12,4.1])box(1.2,.16,1.2,0,y,0,'steel');arrow([0,5.2,0],[0,4.35,0]);}
    else {
        box(5.6,.65,.65,0,1.8,0,'wood');
        for(const x of [-2.4,2.4]){
            box(1,.45,.05,x,1.8,.36,'steel');box(1,.45,.05,x,1.8,-.36,'steel');
            for(const dx of [-.3,.3])rod([x+dx,1.8,-.47],[x+dx,1.8,.47],.055,'steel');
        }
        const compression=variant==='bending-compression';
        arrow([compression?-4:-3.1,1.8,0],[compression?-3.1:-4,1.8,0]);arrow([compression?4:3.1,1.8,0],[compression?3.1:4,1.8,0]);
        if(bending)for(const x of [-1,0,1])arrow([x,3,0],[x,2.25,0]);
    }
}
function roof() {
    for(const z of [-1.6,-.53,.53,1.6]){
        const upper=[],lower=[];
        for(let i=0;i<=24;i++){const x=-3+i*.25,y=1.2+2*(1-(x/3)**2);upper.push([x,y,z]);lower.push([x,y-.26,z]);}
        tube(upper,.055,'steel');tube(lower,.04,'blue');
        for(let i=0;i<=12;i++){const x=-3+i*.5,y=1.2+2*(1-(x/3)**2);rod([x,y,z],[x,y-.26,z],.025,'steel');}
        for(const x of [-3,3])box(.18,1.1,.18,x,.55,z,'steel');
    }
    for(let i=0;i<=12;i++){const x=-3+i*.5,y=1.2+2*(1-(x/3)**2);rod([x,y,-1.7],[x,y,1.7],.035,'steel');}
}
function truss() {
    for(const z of [-.8,.8]){
        rod([-3,.7,z],[3,.7,z],.065,'steel');rod([-3,2,z],[3,2,z],.065,'steel');
        for(let i=0;i<6;i++){const x=-3+i;rod([x,.7,z],[x+1,2,z],.045,'blue');rod([x,2,z],[x+1,.7,z],.035,'steel');mesh(new T.SphereGeometry(.1,16,12),'steel',[x,.7,z]);}
    }
    for(let x=-3;x<=3;x++)rod([x,.7,-.8],[x,.7,.8],.045,'steel');
    for(const x of [-2.8,2.8])support(x,.4);
    for(let x=-2;x<=2;x++)arrow([x,3.1,0],[x,2.25,0]);
}
function reinforcement(variant) {
    if(variant==='boundary'){column('boundary');return;}
    if(variant==='wall'){
        for(let x=-2.6;x<=2.6;x+=.3)rod([x,.4,0],[x,3.4,0],.028,'bar',model,true);
        for(let y=.45;y<=3.4;y+=.25)for(const z of [-.07,.07])rod([-2.7,y,z],[2.7,y,z],.025);
        for(const x of [-2.5,2.5])for(let y=.5;y<=3.4;y+=.25)ring(x,y,0,.4,.4,'xz');
        box(5.9,.3,1,0,.15,0);return;
    }
    if(variant==='anchorage'){
        box(4,1.4,1.5,-.8,1.4,-.4);
        for(const z of [-.4,0,.4])tube([[-2.2,.9,z],[-1.9,.9,z],[-1.8,1.1,z],[-1.8,1.75,z],[-1.5,1.9,z],[3.4,1.9,z]],.055,'bar');
        for(let x=-2;x<=2.8;x+=.17)rod([x,1.85,.35],[x,1.95,.45],.014);return;
    }
    for(let i=0;i<3;i++){
        const x=(i-1)*2;box(1.35,1.5,.5,x,1.5,-.2);
        ring(x,1.5,.1,1,1.16,'xy');
        for(let j=0;j<4+i*2;j++){
            const angle=j/(4+i*2)*Math.PI*2;
            rod([x+Math.cos(angle)*.44,1.5+Math.sin(angle)*.55,-.5],[x+Math.cos(angle)*.44,1.5+Math.sin(angle)*.55,.7],.05,'bar',model,true);
        }
    }
}
function analysis(variant) {
    if(variant==='soil'){
        for(let y=0;y<6;y++)box(4.5,.39,1.6,0,.3+y*.42,-.8,y%2?'soil':'concrete');
        box(2.4,.4,2,0,2.85,0);box(.6,.9,.6,0,3.5,0);arrow([0,4.8,0],[0,4.1,0]);
        for(let i=1;i<4;i++){
            const pts=[];for(let j=0;j<=64;j++){const a=j/64*Math.PI*2;pts.push([Math.sin(a)*(.5+i*.34),2.15-i*.22+Math.cos(a)*(.3+i*.27),.3+i*.12]);}tube(pts,.025,'load');
        }return;
    }
    if(variant==='deflection'){
        box(6,.18,.55,0,2.1,0,'steel');support(-2.8,1.8);support(2.8,1.8);
        const pts=[];for(let i=0;i<=60;i++){const x=-3+i*.1;pts.push([x,2.05-.9*(1-(x/3)**2),.02]);}tube(pts,.045,'load');
        for(let x=-2;x<=2;x+=1)arrow([x,3.4,0],[x,2.4,0]);return;
    }
    frame('cad');
    const pts=[];for(let i=0;i<=80;i++){
        const x=-3+i*.075,y=i<12?.5+i*.13:i<35?2.06:2.06*Math.pow(35/i,1.1);
        pts.push([x,y+.3,2]);
    }
    tube(pts,.045,'load');rod([-3,.35,2],[3.2,.35,2],.018,'steel');rod([-3,.35,2],[-3,3.3,2],.018,'steel');
}

function compose(title, category, definition, slug) {
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);
    const shade=ctx.createLinearGradient(0,0,700,0);shade.addColorStop(0,'rgba(10,25,40,.94)');shade.addColorStop(1,'rgba(10,25,40,0)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,750,H);
    ctx.strokeStyle='#63849a55';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(64,150);ctx.lineTo(1536,150);ctx.moveTo(64,810);ctx.lineTo(1536,810);ctx.stroke();
    ctx.fillStyle='#eaf2f8';ctx.font='600 43px Arial';
    let textSize=43;while(ctx.measureText(title).width>1220){textSize--;ctx.font=`600 ${textSize}px Arial`;}
    ctx.fillText(title,64,91);
    ctx.font='19px Arial';ctx.fillStyle='#a4becf';ctx.fillText(category+' / Ingeniería estructural',66,126);
    ctx.font='600 14px Arial';ctx.fillStyle='#79c9e2';ctx.fillText('RIZABAL & ASOCIADOS',1270,88);
    for(const [index,label] of definition.labels.entries()){
        const y=350+index*91;
        ctx.strokeStyle=index===0?'#d69a69':'#6aa2be';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(66,y-15);ctx.lineTo(97,y-15);ctx.stroke();
        ctx.fillStyle=index===0?'#e2edf5':'#9fb8ca';ctx.font='20px Arial';
        const words=label.split(' ');let line='',rows=0;
        for(const word of words){if(ctx.measureText(line+word).width>270&&line){ctx.fillText(line,66,y+rows*26+16);line='';rows++;}line+=word+' ';}
        ctx.fillText(line.trim(),66,y+rows*26+16);
    }
    ctx.fillStyle='#9db6c6';ctx.font='15px Arial';ctx.fillText('Visualización técnica original · Geometría ilustrativa',66,851);
    ctx.textAlign='right';ctx.fillStyle='#bdcdd8';ctx.fillText('© Rizabal & Asociados · '+slug,1534,851);
    return canvas.toDataURL('image/webp',.94);
}

function documentation(variant) {
    if(variant==='design') {
        frame('predim');
        // Detached reinforced section illustrates the connection to element design.
        const parent=model,section=new T.Group();parent.add(section);model=section;
        box(1.3,1.4,.75,0,1,0);
        for(const x of [-.43,.43])for(const y of [.55,1.45])rod([x,y,-.32],[x,y,.85],.045,'bar',model,true);
        ring(0,1,.6,1.02,1.05,'xy');
        section.position.set(3,0,1);model=parent;return;
    }
    if(variant==='software') {
        frame('cad');
        for(let level=1;level<=3;level++)arrow([-3,level*1.35,0],[-2,level*1.35,0]);
        for(const z of [-.9,.9])rod([-1.8,.15,z],[1.8,4.15,z],.018,'load');
        return;
    }
    if(variant==='takeoff') {
        // Exploded assembly separates concrete, reinforcement and floor quantities.
        for(const level of [0,1,2]){
            const y=.45+level*1.7;
            box(4.4,.16,2.7,0,y,0,level===1?'blue':'concrete');
            if(level===2)gridBars(4.2,2.5,y+.16,0,0,.35);
            for(const x of [-1.9,1.9])for(const z of [-1.1,1.1])box(.22,1.3,.22,x,y+.8,z,level===1?'blue':'concrete');
            if(level===0)for(const x of [-1.9,1.9])for(const z of [-1.1,1.1])box(.8,.2,.8,x,.15,z);
        }
        rod([2.6,.4,1.4],[2.6,4,1.4],.015,'load');return;
    }
    // Original drawing board: plan lines, isolated footings and section details.
    const parent=model,paper=new T.Group();parent.add(paper);model=paper;
    box(6.6,.08,4.4,0,.3,0,'cut');
    const ink='blue';
    for(const x of [-2.4,-.8,.8])for(const z of [-1.5,0,1.5]){
        box(.6,.025,.6,x,.36,z,ink);box(.23,.04,.23,x,.4,z,'steel');
    }
    for(const z of [-1.5,0,1.5])rod([-2.4,.39,z],[.8,.39,z],.025,ink);
    for(const x of [-2.4,-.8,.8])rod([x,.39,-1.5],[x,.39,1.5],.025,ink);
    for(const x of [-2.8,1.2]){
        rod([x,.39,-1.8],[x,.39,1.8],.012,'steel');
        for(const z of [-1.5,0,1.5])rod([x-.1,.39,z],[x+.1,.39,z],.015,'steel');
    }
    for(let i=0;i<3;i++){
        const z=-1.3+i*1.3;
        box(1.1,.025,.75,2.1,.36,z,ink);
        for(const x of [1.7,2.5])for(const dz of [-.23,.23])mesh(new T.SphereGeometry(.055,12,8),'bar',[x,.41,z+dz]);
        rod([1.6,.4,z+.5],[2.6,.4,z+.5],.012,'steel');
    }
    model=parent;
    if(variant==='coordination'){
        paper.scale.setScalar(.65);paper.position.set(-1.6,0,1.1);
        const group=new T.Group();parent.add(group);model=group;frame('predim');
        group.scale.setScalar(.7);group.position.set(1.2,.1,-.5);model=parent;
    }
}

const definitions=await (await fetch('/data.json')).json();
window.renderProgram = async slug => {
    const item=definitions[slug], definition=item.artwork;
    if(!definition)throw Error('Missing original scene: '+slug);
    const scene=new T.Scene();scene.background=new T.Color(0x0d2032);
    model=new T.Group();scene.add(model);
    const handlers={beam,column,slab,foundation,wall,stairs,frame,steel,timber,roof,truss,reinforcement,analysis,documentation};
    if(!handlers[definition.type])throw Error('Unknown scene type');
    handlers[definition.type](definition.variant);
    const bounds=new T.Box3().setFromObject(model),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
    const scale=6.9/Math.max(size.x,size.y*1.28,size.z*1.4);
    model.scale.setScalar(scale);model.position.set(-center.x*scale, -bounds.min.y*scale+.03,-center.z*scale);
    const camera=new T.OrthographicCamera(-6.6,6.6,3.7125,-3.7125,.1,100);
    const targetY=size.y*scale/2;
    camera.position.set(8.5,6.7+targetY,10.5);camera.lookAt(0,targetY,0);camera.updateMatrixWorld();
    model.updateMatrixWorld(true);
    const fitted=new T.Box3().setFromObject(model),corners=[];
    for(const x of [fitted.min.x,fitted.max.x])for(const y of [fitted.min.y,fitted.max.y])for(const z of [fitted.min.z,fitted.max.z])corners.push(new T.Vector3(x,y,z).project(camera));
    const spanX=(Math.max(...corners.map(p=>p.x))-Math.min(...corners.map(p=>p.x)))*W/2;
    const spanY=(Math.max(...corners.map(p=>p.y))-Math.min(...corners.map(p=>p.y)))*H/2;
    camera.zoom=Math.min(1060/spanX,580/spanY);
    // Shift the model to the right to reserve a readable technical annotation column.
    camera.setViewOffset(W,H,-190,-25,W,H);camera.updateProjectionMatrix();
    scene.add(new T.HemisphereLight(0xd1e8ff,0x33404a,2.1));
    const key=new T.DirectionalLight(0xffecd4,4.2);key.position.set(-4,9,7);key.castShadow=true;
    key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-8;key.shadow.camera.right=8;key.shadow.camera.top=8;key.shadow.camera.bottom=-8;key.shadow.normalBias=.025;scene.add(key);
    const rim=new T.DirectionalLight(0x85cfff,3);rim.position.set(6,5,-6);scene.add(rim);
    const fill=new T.DirectionalLight(0xffffff,1.4);fill.position.set(0,2,9);scene.add(fill);
    const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:0x142b3d,roughness:.92}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
    const grid=new T.GridHelper(24,48,0x31536a,0x1b384d);grid.position.y=.005;scene.add(grid);
    renderer.render(scene,camera);
    const data=compose(item.name,item.category,definition,slug);
    scene.traverse(o=>{if(o.geometry)o.geometry.dispose();});floor.material.dispose();
    return data;
};
window.artworkReady=true;

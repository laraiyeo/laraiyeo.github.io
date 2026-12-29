import numpy as np,json,os,struct
D=os.path.join(os.environ.get('FIGURE_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'data'),'')
NJ=22; HIPS,CHEST,HEAD,LA,LF,RA,RF,LT,LS,LB,RT,RS,RB,PROP,SPINE,NECK,CL,CR,HL,HR,TL,TR=range(22)
PARENT={HIPS:-1,SPINE:HIPS,CHEST:SPINE,NECK:CHEST,HEAD:NECK,CL:CHEST,CR:CHEST,LA:CL,RA:CR,LF:LA,RF:RA,HL:LF,HR:RF,LT:HIPS,RT:HIPS,LS:LT,RS:RT,LB:LS,RB:RS,TL:LB,TR:RB,PROP:HR}
ORDER=[HIPS,SPINE,CHEST,NECK,HEAD,CL,CR,LA,RA,LF,RF,HL,HR,LT,RT,LS,RS,LB,RB,TL,TR]
H=json.load(open('human.json')); Q=np.array(H['pivot'])
def q2m(q):
    x,y,z,w=np.moveaxis(q/np.linalg.norm(q,axis=-1,keepdims=True),-1,0)
    return np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1).reshape(q.shape[:-1]+(3,3))
def m2q(M):
    M=np.asarray(M); s=M.shape[:-2]; M=M.reshape(-1,3,3); K=np.zeros((len(M),4,4))
    a=M; K[:,0,0]=a[:,0,0]-a[:,1,1]-a[:,2,2];K[:,1,1]=a[:,1,1]-a[:,0,0]-a[:,2,2];K[:,2,2]=a[:,2,2]-a[:,0,0]-a[:,1,1];K[:,3,3]=a[:,0,0]+a[:,1,1]+a[:,2,2]
    K[:,0,1]=K[:,1,0]=a[:,0,1]+a[:,1,0];K[:,0,2]=K[:,2,0]=a[:,0,2]+a[:,2,0];K[:,1,2]=K[:,2,1]=a[:,1,2]+a[:,2,1]
    K[:,0,3]=K[:,3,0]=a[:,2,1]-a[:,1,2];K[:,1,3]=K[:,3,1]=a[:,0,2]-a[:,2,0];K[:,2,3]=K[:,3,2]=a[:,1,0]-a[:,0,1]
    v=np.linalg.eigh(K)[1][:,:,-1]; v*=np.where(v[:,3:]<0,-1,1); return v.reshape(s+(4,))
def ax(k,a):
    a=np.asarray(a); c,s=np.cos(a),np.sin(a); o,z=np.ones_like(a),np.zeros_like(a)
    r={'X':[o,z,z,z,c,-s,z,s,c],'Y':[c,z,s,z,o,z,-s,z,c],'Z':[c,-s,z,s,c,z,z,z,o]}[k]; return np.stack(r,-1).reshape(a.shape+(3,3))
def align(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
CMU={HIPS:'Hips',SPINE:'Spine',CHEST:'Spine1',NECK:'Neck1',HEAD:'Head',CL:'LeftShoulder',CR:'RightShoulder',LA:'LeftArm',RA:'RightArm',LF:'LeftForeArm',RF:'RightForeArm',HL:'LeftHand',HR:'RightHand',LT:'LeftUpLeg',RT:'RightUpLeg',LS:'LeftLeg',RS:'RightLeg',LB:'LeftFoot',RB:'RightFoot',TL:'LeftToeBase',TR:'RightToeBase'}
UE={HIPS:'pelvis',SPINE:'spine_01',CHEST:'spine_03',NECK:'neck_01',HEAD:'Head',**{a:b+s for s,l in(('_l',(CL,LA,LF,HL,LT,LS,LB,TL)),('_r',(CR,RA,RF,HR,RT,RS,RB,TR))) for a,b in zip(l,('clavicle','upperarm','lowerarm','hand','thigh','calf','foot','ball'))}}
def bvh(n):
    L=open(D+'cmu/'+n+'.bvh').read().split('\n'); names=[];off=[];par=[];ch=[];st=[];i=0
    while not L[i].startswith('MOTION'):
        t=L[i].split()
        if t and t[0] in('ROOT','JOINT'): names.append(t[1]);par.append(st[-1] if st else -1);st.append(len(names)-1);end=False
        elif t and t[0]=='End': st.append(st[-1]);end=True
        elif t and t[0]=='OFFSET':
            if not end: off.append([float(x) for x in t[1:4]])
        elif t and t[0]=='CHANNELS': ch.append(t[2:])
        elif t and t[0]=='}': st.pop(); end=False
        i+=1
    X=np.array([[float(v) for v in l.split()] for l in L[i+3:] if l.strip()]); off=np.array(off); X=X[1:] # (the first frame is a T pose)
    G=[None]*len(names);P=[None]*len(names);c=0
    for k in range(len(names)):
        R=np.repeat(np.eye(3)[None],len(X),0);p=np.repeat(off[k][None],len(X),0)
        for q in ch[k]:
            if 'position' in q: p=p.copy(); p[:,'XYZ'.index(q[0])]=X[:,c]
            else: R=R@ax(q[0],np.radians(X[:,c]))
            c+=1
        if par[k]<0: G[k],P[k]=R,p
        else: G[k]=G[par[k]]@R; P[k]=P[par[k]]+np.einsum('nij,j->ni',G[par[k]],off[k])
    P0=[None]*len(names)
    for k in range(len(names)): P0[k]=off[k]*(0 if par[k]<0 else 1)+(P0[par[k]] if par[k]>=0 else 0)
    ix=[names.index(CMU[j]) if j in CMU else 0 for j in range(NJ)]
    return np.stack([G[k] for k in ix],1),np.stack([P[k] for k in ix],1),np.repeat(np.eye(3)[None],NJ,0),np.array([P0[k] for k in ix]),120.
_glb={}
def glb(f):
    if f in _glb: return _glb[f]
    b=open(D+'quaternius/'+f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bn=b[28+n:]
    def acc(i): a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; c={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]; return np.frombuffer(bn,'<f4',a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
    _glb[f]=(j,acc); return _glb[f]
def ual(f,name,fps=60.,tpose=False):
    j,acc=glb(f); N=j['nodes']; par=[-1]*len(N)
    for i,x in enumerate(N):
        for c in x.get('children',[]): par[c]=i
    A=[a for a in j['animations'] if a['name']==name][0]; T=max(j['accessors'][s['input']]['max'][0] for s in A['samplers']); n=int(round(T*fps))+1; ts=np.arange(n)/fps
    tr={}
    for c in A['channels']:
        s=A['samplers'][c['sampler']]; t=acc(s['input'])[:,0]; v=acc(s['output']); p=c['target']['path']
        if s.get('interpolation')=='CUBICSPLINE': v=v[1::3]
        if p=='rotation':
            v=v.copy(); 
            for k in range(1,len(v)): 
                if v[k]@v[k-1]<0: v[k]*=-1
        tr[(c['target']['node'],p)]=np.stack([np.interp(ts,t,v[:,k]) for k in range(v.shape[1])],1)
    G={};P={};S={}
    def go(i):
        if i in G: return
        x=N[i]; q=tr.get((i,'rotation')); q=np.repeat(np.array(x.get('rotation',[0,0,0,1.]))[None],n,0) if q is None else q; t=tr.get((i,'translation')); t=np.repeat(np.array(x.get('translation',[0,0,0.]))[None],n,0) if t is None else t; R=q2m(q)
        if par[i]<0: G[i],P[i]=R,t
        else: go(par[i]); G[i]=G[par[i]]@R; P[i]=P[par[i]]+np.einsum('nij,nj->ni',G[par[i]],t)
    nm={x.get('name'):i for i,x in enumerate(N)}; ix=[nm[UE[k]] if k in UE else nm['pelvis'] for k in range(NJ)]
    for i in ix+[nm['root']]: go(i)
    g=np.stack([G[i] for i in ix],1); p=np.stack([P[i] for i in ix],1)
    if tpose: return g[0],p[0]
    g0,p0=ual(f,'A_TPose',tpose=True); return g,p,g0,p0,fps
CHILD={LA:LF,RA:RF,LF:HL,RF:HR,LT:LS,RT:RS,LS:LB,RS:RB}
def to_ours(src):
    """Local rotations (T,22,4) and hip positions, on our skeleton, facing as the source does."""
    G,P,G0,P0,fps=src; Rz=lambda s:ax('Z',np.array(s*np.pi/2)); ours=np.repeat(np.eye(3)[None],NJ,0)
    for l,s in(((LA,LF,HL),1),((RA,RF,HR),-1)):
        for k in l: ours[k]=Rz(s)
    # (which way it faces in the T pose)
    fw=(P0[TL]-P0[LB]); yaw=np.arctan2(fw[0]+(P0[TR]-P0[RB])[0],fw[2]+(P0[TR]-P0[RB])[2]); Y=ax('Y',np.array(yaw)); O=np.zeros_like(G)
    for k in range(NJ):
        D_=G[:,k]@G0[k].T; M=Y@ours[k]
        if k in CHILD: a=Y@ours[k]@np.array([0,-1.,0]); M=align(a,P0[CHILD[k]]-P0[k])@M
        O[:,k]=D_@M
    # Forearm and hand share a twist; the hand itself is kept calm
    L=np.zeros(O.shape)
    for k in ORDER: p=PARENT[k]; L[:,k]=O[:,k] if p<0 else np.swapaxes(O[:,p],1,2)@O[:,k]
    L[:,PROP]=np.eye(3); q=m2q(L)
    for t in range(1,len(q)): q[t]*=np.where((q[t]*q[t-1]).sum(-1,keepdims=True)<0,-1,1)
    k=Q[HIPS][1]/(P0[HIPS][1]-min(P0[LB][1],P0[RB][1])+(P0[HIPS][1]-min(P0[LB][1],P0[RB][1]))*.088)
    return q,P[:,HIPS]*k,fps,k
def fk(q,root):
    R=q2m(q); G=np.zeros((len(q),NJ,3,3));X=np.zeros((len(q),NJ,3))
    for k in ORDER+[PROP]:
        p=PARENT[k]
        if p<0: G[:,k]=R[:,k]; X[:,k]=root
        else: G[:,k]=G[:,p]@R[:,k]; X[:,k]=X[:,p]+np.einsum('nij,j->ni',G[:,p],Q[k]-Q[p])
    return G,X
SOLE=[(LB,(.098,0,-.05)),(TL,(.115,0,.23)),(RB,(-.098,0,-.05)),(TR,(-.115,0,.23)),(LB,(.10,0,.10)),(RB,(-.10,0,.10))]
def soles(G,X): return np.stack([X[:,k]+np.einsum('nij,j->ni',G[:,k],np.array(p)-Q[k]) for k,p in SOLE],1)
def resample(q,r,a,b,fps,out=30.,n=None):
    n=n or int(round((b-a)*out))+1; t=np.linspace(a,b,n)*fps; i=np.clip(np.floor(t).astype(int),0,len(q)-2); f=np.clip(t-i,0,1)[:,None]
    o=q[i]*(1-f[...,None])+q[i+1]*f[...,None]; o/=np.linalg.norm(o,axis=-1,keepdims=True); return o,r[i]*(1-f)+r[i+1]*f
# ---- pictures
import base64
_v=np.frombuffer(base64.b64decode(H['mesh']['body2'][0]),np.uint8).reshape(-1,20); BT=np.frombuffer(base64.b64decode(H['mesh']['body2'][1]),'<u2').reshape(-1,3).astype(int)
BP=_v[:,:6].copy().view('<i2')/8000.; BC=_v[:,11]; BJ=_v[:,12:16].astype(int); BW=_v[:,16:20]/255.; BB=np.array(H['bind']).reshape(NJ,3,4)
COL={0:(40,90,200),3:(235,235,235),5:(230,80,40),4:(205,160,130)}
def skinned(G,X,root0=True):
    h=np.c_[BP,np.ones(len(BP))]; b=np.einsum('jab,nb->jna',BB,h); o=np.zeros_like(BP)
    for c in range(4): k=BJ[:,c]; loc=b[k,np.arange(len(BP))]-Q[k]; o+=BW[:,c:c+1]*(X[k]+np.einsum('nij,nj->ni',G[k],loc))
    return o
def sheet(path,rows,size=150,yaw=60,keepx=False):
    from PIL import Image,ImageDraw
    from mh import render
    W=max(len(r[2]) for r in rows); im=Image.new('RGB',(W*size,len(rows)*size)); cc=np.array([COL.get(BC[t[0]],(205,160,130)) for t in BT]); cc[(BJ[BT[:,0],0]==LT)|(BJ[BT[:,0],0]==LS)|(BJ[BT[:,0],0]==LB)]=(90,200,120)
    for y,(name,(q,r),fr) in enumerate(rows):
        G,X=fk(q,r)
        for x,f in enumerate(fr):
            v=skinned(G[f],X[f]); v=v-np.array([X[f,0,0],0,X[f,0,2]]); render('tmp.png',[(v,BT,cc)],views=((yaw,8),),size=size,box=(0,.9,2.2)); c=Image.open('tmp.png'); ImageDraw.Draw(c).text((3,3),(name+' ' if x==0 else '')+str(f),fill=(255,255,0)); im.paste(c,(x*size,y*size))
    im.save(path)

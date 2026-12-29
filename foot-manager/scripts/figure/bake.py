from mh import *
import fast_simplification as fs, pickle, time
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
V,G,J,B,W=load(); N=len(V)
NJ=22; HIPS,CHEST,HEAD,LA,LF,RA,RF,LT,LS,LB,RT,RS,RB,PROP,SPINE,NECK,CL,CR,HL,HR,TL,TR=range(22)
def bone(k):
    L=k.endswith('.L'); s=lambda a,b:a if L else b
    if k in('root','spine05') or k.startswith('pelvis'): return HIPS
    if k in('spine04','spine03'): return SPINE
    if k in('spine02','spine01') or k.startswith('breast'): return CHEST
    if k in('neck01','neck02'): return NECK
    if k.startswith(('clavicle','shoulder01')): return s(CL,CR)
    if k.startswith('upperarm'): return s(LA,RA)
    if k.startswith('lowerarm'): return s(LF,RF)
    if k.startswith(('wrist','finger','metacarpal')): return s(HL,HR)
    if k.startswith('upperleg'): return s(LT,RT)
    if k.startswith('lowerleg'): return s(LS,RS)
    if k.startswith('foot'): return s(LB,RB)
    if k.startswith('toe'): return s(TL,TR)
    return HEAD
w=np.zeros((N,NJ))
for k,l in W.items():
    for i,x in l: w[i,bone(k)]+=x
w/=np.maximum(w.sum(1,keepdims=True),1e-9)
j=lambda n:J[n+'____head']
# Relaxed fingers: each turned about its own knuckle axis
def rot(ax,a):
    ax=ax/np.linalg.norm(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
for S in 'LR':
    side=j('finger5-1.'+S)-j('finger2-1.'+S); fwd=j('finger3-1.'+S)-j('wrist.'+S); palm=np.cross(side,fwd); 
    for f in range(1,6):
        ax=side/np.linalg.norm(side)*(1 if S=='L' else -1)
        M=np.eye(4); 
        for q,ang in zip((1,2,3),((.10,.15,.15) if f==1 else (.30+.05*f,.42,.32))):
            nm=f'finger{f}-{q}.{S}'; h=j(nm)
            # (which way closes the hand: the tip goes towards the palm)
            tip=J[f'finger{f}-3.{S}____tail']; 
            R=rot(ax,ang); t=np.eye(4); t[:3,:3]=R; t[:3,3]=h-R@h; M=M@t
            idx=[(i,x) for i,x in W[nm]]; I=np.array([i for i,_ in idx]); X=np.array([x for _,x in idx])[:,None]
            moved=(np.c_[V[I],np.ones(len(I))]@M.T)[:,:3]; V[I]+= (moved-V[I])*X
P={HIPS:(0,.965,.0),SPINE:(0,1.075,-.015),CHEST:(0,1.215,-.02),NECK:(0,1.505,-.012),HEAD:(0,1.612,.012)}
sh=j('upperarm01.L'); P[CL]=j('clavicle.L'); P[LA]=sh+np.array([-.012,-.004,0]); P[LF]=j('lowerarm01.L'); P[HL]=j('wrist.L'); P[LT]=(.098,.925,.002); P[LS]=j('lowerleg01.L')+np.array([0,0,-.004]); P[LB]=j('foot.L')+np.array([0,.004,-.006]); P[TL]=(j('toe2-1.L')+j('toe3-1.L'))/2
for a,b in((CL,CR),(LA,RA),(LF,RF),(HL,HR),(LT,RT),(LS,RS),(LB,RB),(TL,TR)): P[b]=np.array(P[a])*[-1,1,1]
P[PROP]=P[HR]; P=np.array([P[i] for i in range(NJ)],float)
# ---- cloth cut from the tights
def normals(V,T):
    n=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); o=np.zeros_like(V)
    for k in range(3): np.add.at(o,T[:,k],n)
    return o/np.maximum(np.linalg.norm(o,axis=1,keepdims=True),1e-12)
def sub(T,V,A):
    u,inv=np.unique(T,return_inverse=True); return V[u],inv.reshape(-1,3),A[u]
def clip(V,T,A,f):
    """What's left where f >= 0."""
    X=np.c_[V,A]; X=list(X); out=[]; memo={}
    def cut(a,b):
        k=(min(a,b),max(a,b))
        if k not in memo: t=f[a]/(f[a]-f[b]); X.append(X[a]+(X[b]-X[a])*t); memo[k]=len(X)-1
        return memo[k]
    for t in T:
        p=[f[i]>=0 for i in t]; c=sum(p)
        if c==3: out.append(list(t)); continue
        if c==0: continue
        poly=[]
        for k in range(3):
            a,b=t[k],t[(k+1)%3]
            if f[a]>=0: poly.append(a)
            if (f[a]>=0)!=(f[b]>=0): poly.append(cut(a,b))
        for k in range(1,len(poly)-1): out.append([poly[0],poly[k],poly[k+1]])
    X=np.array(X); T=np.array(out); u,inv=np.unique(T,return_inverse=True); X=X[u]; return X[:,:3],inv.reshape(-1,3),X[:,3:]
def lap(T,n):
    i=np.r_[T[:,0],T[:,1],T[:,2],T[:,1],T[:,2],T[:,0]]; k=np.r_[T[:,1],T[:,2],T[:,0],T[:,0],T[:,1],T[:,2]]
    M=coo_matrix((np.ones(len(i)),(i,k)),shape=(n,n)).tocsr(); M.data[:]=1; d=np.asarray(M.sum(1)).ravel(); return M,np.maximum(d,1)
def border(T):
    from collections import Counter
    c=Counter(tuple(sorted(e)) for t in T for e in((t[0],t[1]),(t[1],t[2]),(t[2],t[0]))); return sorted({i for e,n in c.items() if n==1 for i in e})
def smooth(V,T,it,lam=.5,keep=None):
    M,d=lap(T,len(V)); V=V.copy()
    for _ in range(it):
        q=(M@V)/d[:,None]; k=lam*np.ones(len(V)); 
        if keep is not None: k=k*keep
        V+= (q-V)*k[:,None]
    return V
def subdiv(V,T,A):
    e={}; X=list(np.c_[V,A]); o=[]
    def m(a,b):
        k=(min(a,b),max(a,b))
        if k not in e: X.append((X[a]+X[b])/2); e[k]=len(X)-1
        return e[k]
    for a,b,c in T: x,y,z=m(a,b),m(b,c),m(c,a); o+=[[a,x,z],[x,b,y],[z,y,c],[x,y,z]]
    X=np.array(X); return X[:,:3],np.array(o),X[:,3:]
def seg(p,a,b): d=b-a; return ((p-a)@d)/(d@d)
arm=lambda p:np.where(p[:,0]>=0,seg(p,P[LA],P[LF]),seg(p,P[RA],P[RF]))
fore=lambda p:np.where(p[:,0]>=0,seg(p,P[LF],P[HL]),seg(p,P[RF],P[HR]))
thigh=lambda p:np.where(p[:,0]>=0,seg(p,P[LT],P[LS]),seg(p,P[RT],P[RS]))
shin=lambda p:np.where(p[:,0]>=0,seg(p,P[LS],P[LB]),seg(p,P[RS],P[RB]))
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
Tt=tris(G['helper-tights']); Vt,Tt,At=sub(Tt,V,w)
isarm=At[:,[LA,RA,LF,RF,HL,HR]].sum(1); islow=At[:,[LS,RS,LB,RB,TL,TR]].sum(1); isleg=At[:,[LT,RT]].sum(1)+islow
parts=[] # (name, V, T, weights, part code, t)
from scipy.spatial import ConvexHull
def hulled(v,a,to):
    """Below the waist cloth hangs from what sticks out: over the seat and across the front, not in between."""
    lo,hi=to; tor=a[:,[HIPS,SPINE,CHEST,LT,RT]].sum(1); o=v.copy(); src=v[tor>.6]
    for y0 in np.arange(lo-.03,hi+.03,.012):
        sl=src[np.abs(src[:,1]-y0)<.016]; m=np.where((np.abs(v[:,1]-y0)<=.0061)&(tor>.6))[0]
        if len(sl)<8 or not len(m): continue
        q=sl[:,[0,2]]; h=q[ConvexHull(q).vertices]; c=np.array([0,-.01]); 
        for i in m:
            d=v[i,[0,2]]-c; r=np.linalg.norm(d); d/=max(r,1e-6); best=r
            for k in range(len(h)):
                p,e=h[k],h[(k+1)%len(h)]-h[k]; M=np.array([[d[0],-e[0]],[d[1],-e[1]]]); D=np.linalg.det(M)
                if abs(D)<1e-9: continue
                R,u=np.linalg.solve(M,p-c)
                if R>0 and -1e-6<=u<=1+1e-6: best=max(best,R)
            k=float(ss(hi,hi-.09,v[i,1])); o[i,[0,2]]=c+d*(r+(best-r)*k*.92)
    return o
def edge(v,t,its):
    """Hems without a wobble."""
    from collections import Counter,defaultdict
    c=Counter(tuple(sorted(e)) for q in t for e in((q[0],q[1]),(q[1],q[2]),(q[2],q[0]))); nb=defaultdict(list)
    for (a,b),n in c.items():
        if n==1: nb[a].append(b); nb[b].append(a)
    I=[i for i in nb if len(nb[i])==2]; A=np.array([nb[i][0] for i in I]); Bb=np.array([nb[i][1] for i in I])
    for _ in range(its): q=(v[A]+v[Bb])/2; v[I]+=(q-v[I])*.5
    return v
def reach(y,dirs,c,h=.018):
    """How far the body comes at a height, each way (its hull)."""
    q=Vt[(np.abs(Vt[:,1]-y)<h)&(isarm<.4)][:,[0,2]]; h=q[ConvexHull(q).vertices]; out=np.zeros(len(dirs))
    for k in range(len(h)):
        p,e=h[k],h[(k+1)%len(h)]-h[k]; D=dirs[:,0]*-e[1]+e[0]*dirs[:,1]; D=np.where(np.abs(D)<1e-9,1e-9,D); w=p-c
        R=(w[0]*-e[1]+e[0]*w[1])/D; u=(dirs[:,0]*w[1]-dirs[:,1]*w[0])/D; ok=(R>0)&(u>=-1e-6)&(u<=1+1e-6); out=np.where(ok,np.maximum(out,R),out)
    return out
def hang(v,t,a,y0,y1,rows,ease):
    """From the hips down a shirt goes round both legs, and is cut off straight."""
    from collections import Counter
    c=Counter(tuple(sorted(e)) for q in t for e in((q[0],q[1]),(q[1],q[2]),(q[2],q[0]))); nx={}
    for q in t:
        for i,j in((q[0],q[1]),(q[1],q[2]),(q[2],q[0])):
            if c[tuple(sorted((i,j)))]==1 and v[i,1]<y0+.04 and v[j,1]<y0+.04: nx[i]=j
    s=next(iter(nx)); L=[s]
    while nx[L[-1]]!=s: L.append(nx[L[-1]])
    print('hem',len(L),'of',len(nx)); L=np.array(L); m=np.array([0,.01]); n=len(L); v=v.copy(); v[:,1]=np.maximum(v[:,1],y0+.012*(1-np.exp(-np.maximum(v[:,1]-y0+.03,0)/.03))); v[L,1]=y0
    d=v[L][:,[0,2]]-m; r=np.linalg.norm(d,axis=1)
    # (the way round: evenly, with no doubling back between the legs)
    th=np.unwrap(np.arctan2(d[:,0],d[:,1])); g=np.sign(th[-1]-th[0])*2*np.pi*np.arange(n)/n; e=th-g
    for _ in range(120): e=(np.roll(e,1)+2*e+np.roll(e,-1))/4
    th=e+g; d=np.stack([np.sin(th),np.cos(th)],1); r=np.maximum(r,reach(y0,d,m)+ease); v[L,0]=m[0]+d[:,0]*r; v[L,2]=m[1]+d[:,1]*r; V=[v];T=[t];A=[a]; prev=L; o=len(v)
    for k in range(1,rows+1):
        y=y0+(y1-y0)*k/rows; R=np.maximum(r,reach(y,d,m)+ease)
        for _ in range(6): R=(np.roll(R,1)+2*R+np.roll(R,-1))/4
        r=np.maximum(r,R); now=np.arange(o,o+n); o+=n; q=m+d*r[:,None]; V.append(np.c_[q[:,0],np.full(n,y),q[:,1]]); A.append(a[L])
        i,j,i2,j2=prev,np.roll(prev,-1),now,np.roll(now,-1); T.append(np.r_[np.c_[j,i,i2],np.c_[j,i2,j2]]); prev=now
    v,t,a=np.concatenate(V),np.concatenate(T),np.concatenate(A); k=ss(y0+.075,y0+.03,v[:,1]); k[prev]=0; return smooth(v,t,14,.5,k),t,a
def garment(f,ease,its,name,code,tf,sd=1,hullto=None,hem=None):
    v,t,a=clip(Vt,Tt,At,f); 
    if sd: v,t,a=subdiv(v,t,a)
    n=normals(v,t); n=smooth(n,t,4); n/=np.linalg.norm(n,axis=1,keepdims=True); base=v.copy()
    v=v+n*ease(v,a,n)[:,None]
    if hullto: v=hulled(v,a,hullto)
    b=border(t); keep=np.ones(len(v)); keep[b]=.35; v=smooth(v,t,its,.5,keep); v=edge(v,t,24)
    # (never inside the body)
    k=cKDTree(Vt); nb=normals(Vt,Tt); d,i=k.query(v,4); wd=1/(d+1e-5); wd/=wd.sum(1,keepdims=True); q=(Vt[i]*wd[...,None]).sum(1); m=(nb[i]*wd[...,None]).sum(1); h=((v-q)*m).sum(1); v+=m*(np.maximum(.006-h,0)*(1-ss(hullto[1],hullto[1]-.05,v[:,1]) if hullto else 1))[:,None]
    if hem:
        v,t,a=hang(v,t,a,*hem)
        v=smooth(v,t,60,.5,ss(.05,.02,np.abs(v[:,0]))*ss(1.17,1.10,v[:,1])*(v[:,1]>hem[1]+.002)) # (over the seat, not into it)
    elif hullto: v=smooth(v,t,40,.5,ss(.065,.03,np.abs(v[:,0]))*ss(.99,.95,v[:,1])*ss(.80,.84,v[:,1]))
    parts.append((name,v,t,a,code,tf(v,a)))
# Shirt with its sleeves
ta=arm(Vt); hem=.935; Yt=Vt[:,1]
neck=np.linalg.norm((Vt-np.array([0,1.532,.004]))*[1.0,1.0,.92],axis=1)-np.where(Vt[:,2]>0,.094,.094-.022*ss(0,-.05,Vt[:,2]))
fS=np.where(isarm>.5,(.78-ta)*.27,np.minimum(Yt-hem,np.where(Yt>1.3,np.where(Yt>1.56,-.05,neck),.05)))
def easeS(v,a,n):
    ar=a[:,[LA,RA,LF,RF]].sum(1); y=v[:,1]; tor=.010+.017*ss(1.30,1.02,y)+.010*ss(1.0,.87,y)-.004*ss(1.42,1.49,y); slv=.012+.021*ss(.15,.75,arm(v)); return tor*(1-ar)+slv*ar
garment(fS,easeS,7,'shirt',0,lambda v,a:arm(v)*(a[:,[LA,RA,LF,RF]].sum(1)),hullto=(.86,1.12),hem=(hem,.866,3,.025))
tt=thigh(Vt); fP=np.minimum(1.005-Yt,np.where(isleg>.5,(.70-tt)*.4,.05))
def easeP(v,a,n):
    t=thigh(v); lg=a[:,[LT,RT]].sum(1); return .007+.011*ss(.895,.82,v[:,1])+.030*ss(.05,.7,t)*lg
garment(fP,easeP,6,'shorts',3,lambda v,a:np.clip(thigh(v),0,1),hullto=(.865,1.02))
# A long-sleeved top and long trousers (people in their own clothes: life3d/dressed.js), kept apart from the kit
kit=parts; parts=[]
ta2=fore(Vt); fL=np.where(isarm>.5,(.955-ta2)*.25,np.minimum(Yt-hem,np.where(Yt>1.3,np.where(Yt>1.56,-.05,neck),.05)))
along=lambda v:np.where(fore(v)>0,.5+.5*np.clip(fore(v),0,1),.5*np.clip(arm(v),0,1))
down=lambda v:np.where(shin(v)>0,.5+.5*np.clip(shin(v),0,1),.5*np.clip(thigh(v),0,1))
def easeL(v,a,n):
    ar=a[:,[LA,RA,LF,RF,HL,HR]].sum(1); y=v[:,1]; tor=.010+.017*ss(1.30,1.02,y)+.010*ss(1.0,.87,y)-.004*ss(1.42,1.49,y); slv=.012+.004*ss(.1,.6,arm(v))+.003*ss(.5,1.,arm(v)); return tor*(1-ar)+slv*ar
garment(fL,easeL,8,'long',0,lambda v,a:along(v)*(a[:,[LA,RA,LF,RF,HL,HR]].sum(1)),hullto=(.86,1.12),hem=(hem,.866,3,.018))
fT=np.minimum(1.005-Yt,np.where(isleg>.5,(Yt-.072)*1.,.05))
def easeT(v,a,n):
    t=thigh(v); lg=np.clip(isleg_(a),0,1); return .007+.006*ss(.98,.88,v[:,1])+.004*lg*ss(.2,.9,t)+.005*lg*ss(.45,.1,v[:,1])
isleg_=lambda a:a[:,[LT,RT,LS,RS,LB,RB]].sum(1)
garment(fT,easeT,8,'pants',3,lambda v,a:down(v)*(isleg_(a)>.5),hullto=(.80,1.02))
wear=parts; parts=kit
# Boots: the foot of the tights, without toes, on a flat sole
yb=.098; f=np.where(islow>.5,yb-Yt,-1.)
v,t,a=clip(Vt,Tt,At,f); v,t,a=subdiv(v,t,a); n=normals(v,t); v=v+n*.0065; v=smooth(v,t,5,.5); y=v[:,1]; v[:,1]=np.where(y<.012,-.004,y); v[:,1]-=v[:,1].min()-(-.004)
parts.append(('boots',v,t,a,5,np.clip(v[:,1]/.1,0,1)))
# Skin: hands, arms, neck and head, legs
Tb=tris(G['body']); cx=V[Tb].mean(1); wb=w[Tb].mean(1)
armw=wb[:,[LA,RA,LF,RF]].sum(1); hand=wb[:,[HL,HR]].sum(1)>.5; leg=wb[:,[LT,RT,LS,RS,LB,RB,TL,TR]].sum(1)
isA=(armw>.5)&~hand&(np.where(cx[:,0]>0,seg(cx,P[LA],P[LF]),seg(cx,P[RA],P[RF]))>.45)
ncx=np.linalg.norm((cx-np.array([0,1.532,.004]))*[1.0,1.0,.92],axis=1)-np.where(cx[:,2]>0,.094,.094-.022*ss(0,-.05,cx[:,2]))
hd=((wb[:,HEAD]+wb[:,NECK]>.35)|((cx[:,1]>1.435)&(np.abs(cx[:,0])<.155)))&((ncx<.016)|(cx[:,1]>1.56)); lg=(leg>.5)&(thigh(cx)>.42)&(cx[:,1]>.075)
def skin(mask,code,name,tf):
    v,t,a=sub(Tb[mask],V,w); parts.append((name,v,t,a,code,tf(v,a)))
skin(isA,1,'arms',lambda v,a:np.where(fore(v)>0,.5+.5*np.clip(fore(v),0,1),.5*np.clip(arm(v),0,1)))
skin(hand|((armw>.5)&(np.where(cx[:,0]>0,seg(cx,P[LF],P[HL]),seg(cx,P[RF],P[HR]))>.93)),2,'hands',lambda v,a:np.zeros(len(v)))
q=parts[-1]; hw=q[3][:,[HL,HR]].sum(1); q[1][:]+=normals(q[1],q[2])*(.0018*ss(.6,.2,hw))[:,None] # (the hand reaches a little up over the wrist: no crack between them)
skin(hd&~isA,6,'head',lambda v,a:np.zeros(len(v)))
skin(lg,4,'legs',lambda v,a:np.where(shin(v)>0,.5+.5*np.clip(shin(v),0,1),.5*np.clip(thigh(v),0,1)))
for s in 'lr':
    T=tris(G[f'helper-{s}-eye']); T=T[V[T].mean(1)[:,2]>np.median(V[T].mean(1)[:,2])]; v,t,a=sub(T,V,w); c=v.mean(0); parts.append((s+'eye',v,t,a,11,np.zeros(len(v))))
for p in parts: print(p[0],len(p[1]),len(p[2]))
pickle.dump((parts,P,V,G,w,J),open('parts.pkl','wb'))
col={0:(40,90,200),3:(235,235,235),5:(230,80,40),11:(250,250,250)}
its=[(p[1],p[2],col.get(p[4],(205,160,130))) for p in parts]
render('b1.png',its); render('b2.png',its,views=((0,0),(40,0),(90,0)),box=(0,1.62,.46)); render('b3.png',its,views=((0,0),(40,10),(180,0)),box=(0,.7,.75))
from PIL import Image
render('w1.png',[(p[1],p[2],(60,80,120) if p[4] else (190,170,150)) for p in wear]+[x for x,p in zip(its,parts) if p[4] in(2,5,6,11)],views=((0,0),(60,0),(180,0)))
a=[Image.open(n) for n in('b1.png','b2.png','b3.png')]; s=Image.new('RGB',(a[0].width,sum(i.height for i in a))); y=0
for i in a: s.paste(i,(0,y)); y+=i.height
s.save('b_all.png')

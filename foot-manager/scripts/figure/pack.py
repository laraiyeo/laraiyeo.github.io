import pickle,base64,json,sys
import bake as K
from bake import *
from scipy.spatial import cKDTree
rng=np.random.default_rng(4)
parts=K.parts
# ---- rest: standing straight, arms by his sides
def nz(v): return v/np.linalg.norm(v)
def frame(d,n): d=nz(d); n=nz(n-d*(n@d)); return np.stack([d,n,np.cross(d,n)],1)
def turn(d,n,d2,n2): return frame(np.array(d2,float),np.array(n2,float))@frame(d,n).T
L=lambda a,b:np.linalg.norm(P[b]-P[a]); up=L(LT,LS)+L(LS,LB)+P[LB][1]-P[LT][1]
Q=P+np.array([0,up,0]); R=np.repeat(np.eye(3)[None],NJ,0)
for s,(a,f,h,t,k,b,o,S) in((1,(LA,LF,HL,LT,LS,LB,TL,'L')),(-1,(RA,RF,HR,RT,RS,RB,TR,'R'))):
    d1,d2=P[f]-P[a],P[h]-P[f]; n=np.cross(d1,d2); down=[0,-1,0]
    R[a]=turn(d1,n,down,[-1,0,0])
    F=turn(d2,n,down,[-1,0,0]); kn=(j('finger3-1.'+S)-P[h]); sd=j('finger2-1.'+S)-j('finger5-1.'+S)
    H=turn(kn,sd,down,[-s*.5,0,.87]); rel=H@F.T; tw=np.arctan2(rel[0,2]-rel[2,0],rel[0,0]+rel[2,2]); print(S,'twist left between elbow and hand',np.degrees(tw).round())
    c,q=np.cos(tw*.5),np.sin(tw*.5); R[f]=np.array([[c,0,q],[0,1,0],[-q,0,c]])@F; R[h]=H
    cl=CL if s>0 else CR; dn=np.radians(-9*s); R[cl]=np.array([[np.cos(dn),-np.sin(dn),0],[np.sin(dn),np.cos(dn),0],[0,0,1]])
    Q[a]=Q[cl]+R[cl]@(P[a]-P[cl]); Q[f]=Q[a]-[0,L(a,f),0]; Q[h]=Q[f]-[0,L(f,h),0]
    fw=P[o]-P[b]; fw[1]=0; z=[s*.10,0,1]
    R[t]=turn(P[k]-P[t],fw,down,z); R[k]=turn(P[b]-P[k],fw,down,z); R[b]=R[o]=turn(np.array([0,-1.,0]),fw,down,z)
    Q[k]=Q[t]-[0,L(t,k),0]; Q[b]=Q[k]-[0,L(k,b),0]; Q[o]=Q[b]+R[b]@(P[o]-P[b])
Q[PROP]=Q[HR]; R[PROP]=R[HR]
sc=1.8/(1.8+up); Q=Q*sc
Bm=np.zeros((NJ,3,4))
for i in range(NJ): Bm[i,:,:3]=R[i]*sc; Bm[i,:,3]=Q[i]-R[i]*sc@P[i]
def bent(v,w): h=np.c_[v,np.ones(len(v))]; return np.einsum('nj,jab,nb->na',w,Bm,h)
# ---- hair, grown from the scalp
hv=[p for p in parts if p[0]=='head'][0]; HV,HT,HW=hv[1],hv[2],hv[3]; HN=normals(HV,HT)
line=np.array([[0,1.757],[35,1.752],[55,1.735],[68,1.705],[78,1.662],[88,1.672],[97,1.706],[112,1.692],[125,1.635],[150,1.595],[180,1.588]])
def field(v,shift=0): th=np.degrees(np.arctan2(np.abs(v[:,0]),v[:,2]-.050)); return v[:,1]-np.interp(th,line[:,0],line[:,1])-shift*(1-ss(40,100,th))
C0=np.array([0,1.70,.052])
def bumps(v,f,seed=0): d=(v-C0)/np.linalg.norm(v-C0,axis=1,keepdims=True); return (np.sin(d[:,0]*f+seed)*np.sin(d[:,1]*f*1.13+1.7*seed)+np.sin(d[:,2]*f*.91+d[:,0]*f*.6+2.3)*.8)*.55
def tube(rs,seg=8,joint=None):
    v=[];t=[];w=[]
    for r in rs:
        for i in range(seg): a=i/seg*2*np.pi; v.append([r[0]+np.sin(a)*r[3],r[1],r[2]+.052+np.cos(a)*r[4]]); z=np.zeros(NJ); q=r[5] if len(r)>5 else 0; z[HEAD]=1-q; z[CHEST]=q; w.append(z)
    for j_ in range(len(rs)-1):
        for i in range(seg): a,b=j_*seg+i,j_*seg+(i+1)%seg; c,d=a+seg,b+seg; t+=[[a,b,d],[a,d,c]] if rs[-1][1]>rs[0][1] else [[a,d,b],[a,c,d]]
    return np.array(v),np.array(t),np.array(w)
def scalp(side,top,shift=0,rough=.2,f=16,crown=(1.70,1.775),only=None,extra=None):
    fl=field(HV,shift); 
    if only is not None: fl=np.minimum(fl,only(HV))
    m=np.ones(len(HV),bool); v,t,a=clip(HV,HT,np.c_[HW,HN,fl],np.where((np.abs(HV[:,0])>.079)&(HV[:,1]<1.715)&(HV[:,1]>1.60)&(HV[:,2]>.018)&(HV[:,2]<.078)&(HV[:,1]<1.708),-.01,fl))
    v,t,a=subdiv(v,t,a); w_,n,g=a[:,:NJ],a[:,NJ:NJ+3],a[:,NJ+3]; n=smooth(n,t,6); n/=np.linalg.norm(n,axis=1,keepdims=True)
    k=side+(top-side)*ss(crown[0],crown[1],v[:,1]); k=k*(1+rough*bumps(v,f)); 
    if extra: k=k+extra(v)
    e=ss(-.001,.022,g); v=v+n*(.0015+(k-.0015)*e)[:,None]; v=smooth(v,t,2); return v,t,w_,np.clip(g/.03,0,1)
def join(*L):
    v=[];t=[];w=[];g=[];o=0
    for q in L: v.append(q[0]); t.append(q[1]+o); w.append(q[2]); g.append(q[3] if len(q)>3 else np.ones(len(q[0]))); o+=len(q[0])
    return np.concatenate(v),np.concatenate(t),np.concatenate(w),np.concatenate(g)
fr=lambda v,z0=.02,z1=.08:ss(z0,z1,v[:,2]-.062)
def locs(n,r,y0,y1,out=1.06,top=1.76):
    o=[]
    for i in range(n):
        a=np.pi*(.36+i/(n-1)*1.28); x,z=np.sin(a)*r,np.cos(a)*r*1.18-.012; o.append(tube([[x*.55,top,z*.55-.01,.010,.010],[x*.97,1.735,z*.97,.011,.011],[x*out,1.66,z*out,.010,.010],[x*out*1.02,(y0+1.66)/2,z*out*1.02,.009,.009,.1],[x*out,y0+rng.random()*(y1-y0),z*out,.003,.003,.3]],6))
    return o
HAIR={
 'buzz':lambda:scalp(.0022,.003,rough=0),
 'short':lambda:scalp(.007,.015,extra=lambda v:.004*fr(v)),
 'fade':lambda:scalp(.0018,.017,crown=(1.715,1.765),extra=lambda v:.004*fr(v)),
 'quiff':lambda:scalp(.006,.020,extra=lambda v:.030*fr(v,.03,.085)*ss(1.74,1.775,v[:,1])),
 'afro':lambda:scalp(.040,.060,rough=.07,f=26,shift=-.004,crown=(1.66,1.76)),
 'shortAfro':lambda:scalp(.018,.030,rough=.09,f=28,crown=(1.67,1.76)),
 'long':lambda:join(scalp(.013,.016,rough=.12),tube([[0,1.765,-.075,.05,.03],[0,1.70,-.092,.086,.036],[0,1.60,-.078,.088,.042,.1],[0,1.50,-.090,.078,.034,.5],[0,1.425,-.098,.056,.020,.8],[0,1.40,-.098,.01,.006,.9]],12)),
 'bun':lambda:join(scalp(.006,.008,rough=.08),tube([[0,1.835,-.092,.003,.003],[0,1.825,-.095,.030,.028],[0,1.80,-.098,.038,.035],[0,1.772,-.095,.032,.028],[0,1.755,-.088,.012,.012]],10)),
 'mohawk':lambda:scalp(.002,.050,rough=.16,f=30,extra=lambda v:-.047*ss(.016,.034,np.abs(v[:,0]))*ss(1.70,1.775,v[:,1])),
 'curtains':lambda:join(scalp(.015,.020,extra=lambda v:.012*fr(v)*ss(.0,.03,np.abs(v[:,0]))),*[tube([[s*.012,1.80,.075,.014,.016],[s*.040,1.788,.098,.022,.016],[s*.068,1.755,.092,.018,.016],[s*.084,1.71,.066,.010,.014],[s*.088,1.685,.052,.003,.004]],7) for s in(1,-1)]),
 'locs':lambda:join(scalp(.010,.016,rough=.3,f=34),*locs(15,.086,1.46,1.53)),
 'topLocs':lambda:join(scalp(.002,.012,crown=(1.72,1.765),rough=.3,f=34),*[tube([[x,1.775,z,.011,.011],[x*1.6,1.820,z*1.45,.012,.012],[x*2.5,1.815,z*2.0,.010,.010],[x*3.0,1.780,z*2.3,.003,.003]],6) for x,z in[(np.sin(i/11*6.283)*.028,np.cos(i/11*6.283)*.03-.005) for i in range(11)]]),
 'ponytail':lambda:join(scalp(.007,.009,rough=.1),tube([[0,1.765,-.095,.014,.014],[0,1.752,-.125,.020,.018],[0,1.69,-.140,.026,.022],[0,1.59,-.142,.022,.018,.1],[0,1.50,-.138,.004,.004,.2]],9)),
 'mullet':lambda:join(scalp(.006,.017,extra=lambda v:.004*fr(v)),tube([[0,1.70,-.086,.066,.030],[0,1.62,-.080,.072,.032],[0,1.53,-.086,.058,.022,.3],[0,1.475,-.092,.036,.010,.6]],11)),
 'halfUp':lambda:join(scalp(.010,.012,rough=.1),tube([[0,1.74,-.08,.06,.03],[0,1.67,-.088,.078,.032],[0,1.56,-.082,.074,.034,.2],[0,1.46,-.094,.050,.018,.7]],12),tube([[0,1.832,-.085,.003,.003],[0,1.822,-.088,.024,.022],[0,1.80,-.09,.030,.028],[0,1.775,-.088,.014,.013]],9)),
 'puff':lambda:join(scalp(.004,.006,rough=.05),tube([[0,1.872,-.062,.004,.004],[0,1.860,-.066,.045,.042],[0,1.822,-.070,.074,.068],[0,1.782,-.072,.072,.066],[0,1.747,-.064,.036,.034]],12)),
}
# ---- soft shadow where little light gets in
allV=[];allT=[];o=0
for p in parts:
    v,t=(fs.simplify(p[1],p[2],target_count=max(24,int(len(p[2])*.09))) if len(p[2])>200 else(p[1],p[2])); allV.append(v);allT.append(t+o);o+=len(v)
OV=np.concatenate(allV);OT=np.concatenate(allT); A,E1,E2=OV[OT[:,0]],OV[OT[:,1]]-OV[OT[:,0]],OV[OT[:,2]]-OV[OT[:,0]]
QUICK=len(sys.argv)>1
def ao(v,n,rays=40,far=.30):
    if QUICK: return np.ones(len(v))
    out=np.zeros(len(v)); dirs=rng.normal(size=(rays,3)); dirs/=np.linalg.norm(dirs,axis=1,keepdims=True)
    for d in dirs:
        s=np.sign(n@d); s[s==0]=1; D=d*s[:,None]; cw=np.abs(n@d); ori=v+n*.006
        hit=np.zeros(len(v),bool)
        for sg in(1,-1):
            I=np.where(s==sg)[0]; dd=d*sg; Pq=np.cross(dd,E2); det=(E1*Pq).sum(1); ok=np.abs(det)>1e-12; iv=np.where(ok,1/np.where(ok,det,1),0)
            for c in range(0,len(I),800):
                q=I[c:c+800]; T_=ori[q][:,None]-A[None]; u=(T_*Pq).sum(2)*iv; Qv=np.cross(T_,E1[None]); vv=(Qv@dd)*iv; tt=(Qv*E2).sum(2)*iv; hit[q]=((u>=0)&(vv>=0)&(u+vv<=1)&(tt>.004)&(tt<far)&ok).any(1)
        out+=np.where(hit,0,cw); 
    return np.clip(out/ (np.abs(n@dirs.T).sum(1)),0,1)
LOD=[dict(shirt=1500,shorts=620,boots=620,arms=420,hands=900,head=2300,legs=520,leye=40,reye=40),dict(shirt=560,shorts=220,boots=180,arms=170,hands=150,head=560,legs=230),dict(shirt=170,shorts=80,boots=48,arms=60,hands=32,head=90,legs=84)]
def lod(p,n):
    name,V0,T0,W0,code,t0=p; N0=normals(V0,T0)
    v,t=(fs.simplify(V0,T0,target_count=n) if n<len(T0) else(V0,T0)); v=np.array(v,float); t=np.array(t)
    d,i=cKDTree(V0).query(v,3); wd=1/(d+1e-6); wd/=wd.sum(1,keepdims=True); mix=lambda X:(X[i]*(wd[...,None] if X.ndim>1 else wd)).sum(1)
    n_=mix(N0); own=normals(v,t); n_=n_+own*.35; n_/=np.linalg.norm(n_,axis=1,keepdims=True); return v,t,mix(W0),n_,mix(t0),code
def packed(L):
    vb=[];ib=[];o=0
    for v,t,w,n,tt,code,a in L:
        k=np.argsort(-w,axis=1)[:,:4]; x=np.take_along_axis(w,k,1); x/=x.sum(1,keepdims=True); q=np.round(x*255).astype(int); q[:,0]+=255-q.sum(1)
        m=len(v); b=np.zeros((m,24),np.uint8); b[:,0:6]=np.round(v*8000).astype('<i2').view(np.uint8).reshape(m,6); b[:,6]=np.clip(tt,0,1)*255; b[:,7]=np.clip(a,0,1)*255
        b[:,8:11]=np.round(n*127).astype(np.int8).view(np.uint8).reshape(m,3); b[:,11]=code; b[:,12:16]=k; b[:,16:20]=q
        vb.append(b); ib.append(t+o); o+=m
    b=np.concatenate(vb)[:,:20]; i=np.concatenate(ib).astype('<u2'); return b.tobytes(),i.tobytes()
out={}
b64=lambda b:base64.b64encode(b).decode()
prev=[]
for k,cnt in enumerate(LOD):
    L=[]
    for p in parts:
        if p[0] in cnt: v,t,w_,n,tt,c=lod(p,cnt[p[0]]); L.append((v,t,w_,n,tt,c,ao(v,n,40 if k<2 else 24)))
    vb,ib=packed(L); out['body%d'%k]=[b64(vb),b64(ib)]; print('body',k,len(vb)//20,'v',len(ib)//6,'t'); prev.append(L)
hp={}
for name,f in HAIR.items():
    r=f(); hp[name]=r; 
    for k,(n) in enumerate((620,170)):
        q=lod((name,r[0],r[1],r[2],7,r[3]),min(n,len(r[1]))); a=.55+.45*np.clip((q[0]-C0)@np.array([0,1,0])/.1+.6,0,1); vb,ib=packed([(*q[:4],q[4],7,a)]); out[f'hair{k}:{name}']=[b64(vb),b64(ib)]
# ---- clothes: what's next to them takes their light, not the kit
def around(L):
    global A,E1,E2
    vs=[];ts=[];o=0
    for p in L:
        v,t=(fs.simplify(p[1],p[2],target_count=max(24,int(len(p[2])*.09))) if len(p[2])>200 else(p[1],p[2])); vs.append(v);ts.append(t+o);o+=len(v)
    OV=np.concatenate(vs);OT=np.concatenate(ts); A,E1,E2=OV[OT[:,0]],OV[OT[:,1]]-OV[OT[:,0]],OV[OT[:,2]]-OV[OT[:,0]]
around(K.wear+[p for p in parts if p[0] in('hands','head','boots')])
WEAR=[]
for k,cnt in enumerate((dict(long=2100,pants=1500),dict(long=640,pants=420))):
    L=[]
    for p in K.wear: v,t,w_,n,tt,c=lod(p,cnt[p[0]]); L.append((v,t,w_,n,tt,c,ao(v,n)))
    WEAR.append(L); vb,ib=packed(L); out['wear%d'%k]=[b64(vb),b64(ib)]; print('wear',k,len(vb)//20,'v',len(ib)//6,'t')
json.dump(dict(mesh=out,bind=np.round(Bm,5).reshape(NJ,12).tolist(),pivot=np.round(Q,4).tolist()),open('human.json','w'))
import os; print('human.json',os.path.getsize('human.json')//1024,'KB'); print('pivot',Q.round(3).tolist())
if __name__=='__main__':
    colr={0:(40,90,200),3:(235,235,235),5:(230,80,40),7:(50,35,25),11:(250,250,250)}
    its=lambda k:[(bent(l[0],l[2]),l[1],colr.get(l[5],(205,160,130))) for l in prev[k]]
    hr=lambda n:(bent(hp[n][0],hp[n][2]),hp[n][1],(60,42,30))
    render('p1.png',its(0)+[hr('short')],views=((0,0),(60,0),(180,0)),size=560); render('p2.png',its(1)+[hr('fade')],views=((0,0),(60,0),(180,0)),size=560); 
    render('w2.png',[(bent(l[0],l[2]),l[1],(60,80,120) if l[5] else (190,170,150)) for l in WEAR[0]]+[x for x,l in zip(its(0),prev[0]) if l[5] in(2,5,6,11)],views=((0,0),(60,0),(180,0)),size=560)
    names=list(HAIR); from PIL import Image
    ims=[Image.open('p1.png'),Image.open('p2.png')]
    for a in range(0,16,6):
        row=Image.new('RGB',(1680,280))
        for i,n in enumerate(names[a:a+6]):
            render('h.png',[x for x in its(0)[5:]]+[hr(n)],views=((25,0),(125,0)) ,size=140*2,box=(0,1.70,.46)); im=Image.open('h.png').crop((0,0,560,280)).resize((280,140)); row.paste(im,(i*280,0))
        ims.append(row.crop((0,0,1680,140)).resize((1680,140)))
    s=Image.new('RGB',(1680,sum(i.height for i in ims))); y=0
    for i in ims: s.paste(i,(0,y)); y+=i.height
    s.save('p_all.png')

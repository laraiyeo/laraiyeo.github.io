import sys; from clips import *
def cut(src,a,b): return (src[0][a:b],src[1][a:b],*src[2:])
def turned(c,i,axis=1):
    """Heading by where his head is from his hips (lying), at frame i."""
    G=q2m(c['q'][i,HIPS]); d=G[:,1]; R=ax('Y',np.array(-np.arctan2(d[0],d[2]))); c['q'][:,HIPS]=m2q(R[None]@q2m(c['q'][:,HIPS])); return c
# side to side: he faces +z, goes to his left (+x)
def shuffle():
    s=cut(bvh('102_28'),520,660); q,r,f,k=to_ours(s); q=cont(q); G=q2m(q[:,HIPS]); y=np.arctan2(G[:,0,2].mean(),G[:,2,2].mean()); d=r[110]-r[10]; go=np.arctan2(d[0],d[2]); R=ax('Y',np.array(np.pi/2-go)); q[:,HIPS]=m2q(R[None]@q2m(q[:,HIPS])); r=r@R.T
    print('shuffle faces',round(float(np.degrees(y+np.pi/2-go)),1)); return q,r,f
def loopof(q,r,f,name,lo,hi,fps=30):
    F=np.concatenate([(q[:,[LT,RT,LS,RS,LA,RA,SPINE]]).reshape(len(q),-1),r[:,1:2]*3],1); F=np.c_[F,np.gradient(F,axis=0)*6]; best=None
    for L in range(int(lo*f),int(hi*f)):
        for a in range(2,len(q)-L-2,2):
            e=np.linalg.norm(F[a]-F[a+L])
            if best is None or e<best[0]: best=(e,a,a+L)
    _,a,b=best; P=(b-a)/f; n=int(round(P*fps)); q2,r2=resample(q,r,a/f,a/f+P*(n-1)/n,f,n=n); t=r[b]-r[a]; r2=r2-t[None]*(np.arange(n)/n)[:,None]*[1,0,1]
    m=max(2,int(n*.25)); qb,rb=resample(q,r,max(0,(a/f-P)),a/f-P/n,f,n=n) if a/f-P>=0 else (None,None)
    # (the seam: spread over the whole loop)
    d=q2[0]*np.where((q2[0]*q[b]).sum(-1,keepdims=True)<0,-1,1)-q[b]
    for i in range(n): q2[i]+=d*(i/n)**2; q2[i]/=np.linalg.norm(q2[i],axis=-1,keepdims=True); r2[i,1]+=(r[a,1]-r[b,1])*(i/n)**2
    r2[:,[0,2]]-=r2[:,[0,2]].mean(0); r2=ground(q2,r2,2); G,X=fk(q2,r2); st=float(np.hypot(t[0],t[2])); print(name,best,'n',n,'P',round(P,2),'stride',round(st,2),'v',round(st/P,2)); return dict(q=cont(q2),r=r2,loop=1,stride=st,fps=n/P)
q,r,f=shuffle(); C['side']=loopof(q,r,f,'side',.4,.75)
s=cut(bvh('76_11'),120,370); q,r,f,k=to_ours(s); G=q2m(q[:,HIPS]); y=np.arctan2(G[:,0,2].mean(),G[:,2,2].mean()); R=ax('Y',np.array(-y)); q[:,HIPS]=m2q(R[None]@q2m(q[:,HIPS])); r=r@R.T; b=loopof(cont(q),r,f,'back',.8,1.5)
G,X=fk(b['q'],b['r']); k0=int(np.argmax((X[:,LB]-X[:,HIPS])[:,2])); b['q']=np.roll(b['q'],-k0,0); b['r']=np.roll(b['r'],-k0,0); C['back']=b
def add(n,c,**o): c.update(o); C[n]=c
add('shot',once(bvh('11_01'),'shot',(404-54)/120,(404+80)/120,yawat=.45),at=54/120)
add('pass',once(bvh('10_05'),'pass',(302-42)/120,(302+62)/120,yawat=.4),at=42/120)
add('jump',once(bvh('13_41'),'jump',118/120,262/120),at=(200-118)/120)
s=once(ual(U2,'Slide_Start'),'s',0,.72); add('slide',s,at=.3)
add('slideup',once(ual(U2,'Slide_Exit'),'x',.1,.5))
add('getup',once(ual(U2,'LayToIdle'),'g',.1,1.45,yawat=1))
add('trip',turned(once(bvh('90_16'),'t',(270+31*4)/120,(270+62*4)/120,face=False),18))
add('knock',once(ual(U2,'Hit_Knockback'),'k',.1,.8,yawat=0))
add('throw',once(ual(U2,'OverhandThrow'),'o',.1,1.1),at=.3)
# (they were stood with their feet far apart)
def narrow(c,a):
    R=ax('Z',np.array(-a)); q=c['q']
    for t,b,s in((LT,LB,1),(RT,RB,-1)):
        M=ax('Z',np.array(-a*s)); G=q2m(q[:,HIPS]); T=q2m(q[:,t]); q[:,t]=m2q(np.swapaxes(G,1,2)@M@G@T)
        g=G@q2m(q[:,t])@q2m(q[:,t+1]); q[:,b]=m2q(np.swapaxes(g,1,2)@M.T@g@q2m(q[:,b]))
    c['q']=cont(q); c['r']=ground(c['q'],c['r'],2)
for n in('idle','folded','talk'): narrow(C[n],.125)
if __name__=='__main__':
    out={};tot=0; J21=[j for j in range(NJ) if j!=PROP]
    for n,c in C.items():
        q=cont(c['q']); f=c['fps']
        i16=np.round(q[:,J21]*32767).astype('<i2'); h=np.round(c['r']*8000).astype('<i2'); b=np.concatenate([h.reshape(len(q),-1),i16.reshape(len(q),-1)],1).astype('<i2').tobytes(); tot+=len(b)
        o=dict(n=len(q),fps=round(float(f),3),loop=c.get('loop',0),d=base64.b64encode(b).decode())
        if 'stride' in c: o['stride']=round(c['stride'],3)
        if 'at' in c: o['at']=round(c['at'],3)
        out[n]=o; print(n,o['n'],o['fps'],o.get('stride'),o.get('at'))
    json.dump(out,open('motion.json','w')); print('bytes',tot)
    rows=[(n,(C[n]['q'],C[n]['r']),np.linspace(0,len(C[n]['q'])-1,12).astype(int)) for n in('walk','jog','run','fast','sprint','side','back','shot','pass','jump','slide','slideup','getup','trip','knock','throw')]
    if len(sys.argv)>1: sheet('m4.png',rows,size=100)

from mo import *
import base64,sys
def heading(q,r,way=None):
    """Turned so that he travels (or faces) +z."""
    if way is None: d=r[-1]-r[0]; y=np.arctan2(d[0],d[2])
    else:
        G=q2m(q[:,HIPS]); f=G[:,:,2].mean(0); y=np.arctan2(f[0],f[2])
    R=ax('Y',np.array(-y)); q=q.copy(); q[:,HIPS]=m2q(R[None]@q2m(q[:,HIPS])); return q,r@R.T
def cont(q):
    q=q.copy()
    for t in range(1,len(q)): q[t]*=np.where((q[t]*q[t-1]).sum(-1,keepdims=True)<0,-1,1)
    return q
def smoothq(q,s=1.0):
    k=np.exp(-.5*(np.arange(-3,4)/s)**2);k/=k.sum(); p=np.pad(q,((3,3),(0,0),(0,0)),'edge'); o=sum(k[i]*p[i:i+len(q)] for i in range(7)); return o/np.linalg.norm(o,axis=-1,keepdims=True)
def ground(q,r,pct=3):
    G,X=fk(q,r); s=soles(G,X)[...,1].min(1); r=r.copy(); r[:,1]-=np.percentile(s,pct); return r
def gait(src,name,fps=30,search=None,exact=False):
    q,r,f,k=to_ours(src); q,r=heading(q,r); q=cont(q)
    if exact: a,b=0,len(q)-1
    else:
        F=np.concatenate([(q[:,[LT,RT,LS,RS,LA,RA,SPINE]]*np.sign(q[:,[LT,RT,LS,RS,LA,RA,SPINE],3:])).reshape(len(q),-1),r[:,1:2]*3],1); dF=np.gradient(F,axis=0)*6; F=np.c_[F,dF]; best=None
        lo,hi=int(search[0]*f),int(search[1]*f)
        for L in range(lo,hi):
            for a in range(4,len(q)-L-4,2):
                e=np.linalg.norm(F[a]-F[a+L])+.0008*L
                if best is None or e<best[0]: best=(e,a,a+L)
        a,b=best[1],best[2]; print(name,'loop',best)
    P=(b-a)/f; n=max(8,int(round(P*fps))); m=max(2,int(n*.22)); tt=np.arange(n)/n*P; 
    one=lambda t:(lambda i,fr:(lambda o:(o/np.linalg.norm(o,axis=-1,keepdims=True),r[i]*(1-fr)[:,None]+r[i+1]*fr[:,None]))(q[i]*(1-fr)[:,None,None]+q[i+1]*fr[:,None,None]))(np.clip(np.floor(t).astype(int),0,len(q)-2),np.clip(t-np.floor(t),0,1))
    qa,ra=one(a+tt*f); travel=(r[b]-r[a]); ra=ra-travel[None]*(np.arange(n)/n)[:,None]*[1,0,1]
    if not exact: # the end runs into the beginning
        qb,rb=one(np.clip(a+(tt-P)*f,0,None)); rb=rb-travel[None]*(np.arange(n)/n-1)[:,None]*[1,0,1]
        for i in range(n):
            w=max(0,(i-(n-m))/m); w=w*w*(3-2*w); s=np.where((qa[i]*qb[i]).sum(-1,keepdims=True)<0,-1,1); qa[i]=qa[i]*(1-w)+qb[i]*s*w; qa[i]/=np.linalg.norm(qa[i],axis=-1,keepdims=True); ra[i]=ra[i]*(1-w)+rb[i]*w
    ra[:,[0,2]]-=ra[:,[0,2]].mean(0); ra=ground(qa,ra,2)
    G,X=fk(qa,ra); z=(X[:,LB]-X[:,HIPS])[:,2]; k0=int(np.argmax(z)); qa=np.roll(qa,-k0,0); ra=np.roll(ra,-k0,0)
    st=float(np.linalg.norm(travel[[0,2]])); print(name,'n',n,'period',round(P,3),'stride',round(st,2),'speed',round(st/P,2)); return dict(q=cont(qa),r=ra,loop=1,stride=st,fps=n/P)
def still(src,name,secs=None,fps=20):
    q,r,f,k=to_ours(src); q,r=heading(q,r,1); q=cont(q); P=(len(q)-1)/f; n=int(round(P*fps)); q,r=resample(q,r,0,P*(n-1)/n,f,n=n); r[:,[0,2]]-=r[:,[0,2]].mean(0); return dict(q=q,r=ground(q,r,2),loop=1,fps=n/P)
def once(src,name,a,b,face=True,fps=30,sm=0,pct=3,keepxz=False,yawat=None):
    q,r,f,k=to_ours(src); q=cont(q); q,r=resample(q,r,a,b,f)
    if sm: q=smoothq(q,sm)
    i=int((yawat if yawat is not None else 0)*(len(q)-1)); fz=q2m(q[i,HIPS])[:,2]; R=ax('Y',np.array(-np.arctan2(fz[0],fz[2]))) if face else np.eye(3); q[:,HIPS]=m2q(R[None]@q2m(q[:,HIPS])); r=r@R.T; r[:,[0,2]]*=0; return dict(q=cont(q),r=ground(q,r,pct),loop=0,fps=30.)
def chain(*c):
    q=np.concatenate([x['q'] for x in c]); r=np.concatenate([x['r'] for x in c]); return dict(q=cont(q),r=r,loop=0,fps=30.)
U1,U2='ual1.glb','ual2.glb'
C={}
C['idle']=still(ual(U1,'Idle_Loop'),'idle'); C['folded']=still(ual(U2,'Idle_FoldArms_Loop'),'folded'); C['talk']=still(ual(U1,'Idle_Talking_Loop'),'talk'); C['sit']=still(ual(U1,'Sitting_Idle_Loop'),'sit'); C['dance']=still(ual(U1,'Dance_Loop'),'dance',fps=30)
C['walk']=gait(ual(U1,'Walk_Loop'),'walk',exact=True); C['jog']=gait(bvh('16_35'),'jog',search=(.6,.95)); C['run']=gait(bvh('09_01'),'run',search=(.55,.85)); C['fast']=gait(ual(U1,'Jog_Fwd_Loop'),'fast',exact=True); C['sprint']=gait(ual(U1,'Sprint_Loop'),'sprint',exact=True)
def side(n,a,b,search):
    s=bvh(n); s=(s[0][a:b],s[1][a:b],*s[2:]); q,r,f,k=to_ours(s); d=r[-1]-r[0]; print(n,'moves',d.round(2)); return s
if __name__=='__main__':
    for n in('102_27','102_28'):
        q,r,f,k=to_ours(bvh(n)); fz=q2m(q[:,HIPS])[:,:,2]; v=np.gradient(r,axis=0)*f; y=np.arctan2(fz[:,0],fz[:,2]); vs=np.convolve(v[:,0]*np.cos(y)-v[:,2]*np.sin(y),np.ones(20)/20,'same'); vf=np.convolve(v[:,0]*np.sin(y)+v[:,2]*np.cos(y),np.ones(20)/20,'same')
        print(n,'left',[round(float(x),1) for x in vs[::15]],'fwd',[round(float(x),1) for x in vf[::15]])
    q,r,f,k=to_ours(bvh('76_11')); fz=q2m(q[:,HIPS])[:,:,2]; v=np.gradient(r,axis=0)*f; y=np.arctan2(fz[:,0],fz[:,2]); print('76_11 fwd',[round(float(x),1) for x in np.convolve(v[:,0]*np.sin(y)+v[:,2]*np.cos(y),np.ones(20)/20,'same')[::15]])
    q,r,f,k=to_ours(bvh('76_09')); fz=q2m(q[:,HIPS])[:,:,2]; v=np.gradient(r,axis=0)*f; y=np.arctan2(fz[:,0],fz[:,2]); print('76_09 fwd',[round(float(x),1) for x in np.convolve(v[:,0]*np.sin(y)+v[:,2]*np.cos(y),np.ones(20)/20,'same')[::30]])

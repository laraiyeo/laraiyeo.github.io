"""Loads the MakeHuman base (CC0), makes an athlete of it, in metres with his feet on 0. """
import json, os, numpy as np
D=os.path.join(os.environ.get('FIGURE_DATA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'data'),'makehuman','')
def load():
    V=[];G={};cur=None
    for l in open(D+'base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): cur=l[2:].strip(); G.setdefault(cur,[])
        elif l.startswith('f '): G[cur].append([int(x.split('/')[0])-1 for x in l.split()[1:]])
    V=np.array(V)
    def tgt(n,k):
        for l in open(D+'targets/'+n+'.target'):
            if l[0]=='#' or not l.strip(): continue
            a=l.split(); V[int(a[0])]+=np.array([float(x) for x in a[1:4]])*k
    for n in ['caucasian-male-young','african-male-young','asian-male-young']: tgt(n,1/3)
    tgt('universal-male-young-maxmuscle-averageweight',.5); tgt('universal-male-young-averagemuscle-averageweight',.5)
    tgt('male-young-maxmuscle-averageweight-idealproportions',.4); tgt('male-young-averagemuscle-averageweight-idealproportions',.4)
    S=json.load(open(D+'default.mhskel')); W=json.load(open(D+'default_weights.mhw'))['weights']
    J={k:V[v].mean(0) for k,v in S['joints'].items()}
    body=sorted({i for f in G['body'] for i in f}); lo=V[body,1].min(); hi=V[body,1].max(); s=1.8/(hi-lo)
    f=lambda p:(p-np.array([0,lo,0]))*s
    return f(V),G,{k:f(v) for k,v in J.items()},S['bones'],W
def tris(F): 
    o=[]
    for f in F:
        for k in range(1,len(f)-1): o.append([f[0],f[k],f[k+1]])
    return np.array(o)
def render(path,items,views=((0,0),(90,0),(180,0)),size=520,box=None,light=(.4,.7,.6)):
    from PIL import Image,ImageDraw
    im=Image.new('RGB',(size*len(views),size),(120,130,125))
    for n,(yaw,pit) in enumerate(views):
        dr=ImageDraw.Draw(im); c,s=np.cos(np.radians(yaw)),np.sin(np.radians(yaw)); cp,sp=np.cos(np.radians(pit)),np.sin(np.radians(pit))
        R=np.array([[c,0,-s],[0,1,0],[s,0,c]]); R=np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@R
        P=[];C=[]
        for V,T,col in items:
            q=V@R.T; t=q[T]; nn=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); l=np.linalg.norm(nn,axis=1)+1e-12; nn/=l[:,None]
            keep=nn[:,2]>0; L=np.array(light)/np.linalg.norm(light); sh=.25+.75*np.clip(nn@L,0,1)
            cc=np.array(col,float) if np.ndim(col)>1 else np.tile(np.array(col,float),(len(T),1))
            P.append(t[keep]); C.append((cc*sh[:,None])[keep])
        P=np.concatenate(P);C=np.concatenate(C); o=np.argsort(P[:,:,2].mean(1))
        cx,cy,h=box or (0,.92,1.95)
        for i in o:
            x=(P[i,:,0]-cx)/h*size+size/2+n*size; y=size/2-(P[i,:,1]-cy)/h*size
            dr.polygon(list(zip(x,y)),fill=tuple(int(v) for v in np.clip(C[i],0,255)))
    im.save(path)

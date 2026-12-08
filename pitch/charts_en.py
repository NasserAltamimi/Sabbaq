import json, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from matplotlib.patches import Polygon as MPoly
from matplotlib.colors import LinearSegmentedColormap, Normalize
import arabic_reshaper
from bidi.algorithm import get_display
from shapely.geometry import shape
plt.rcParams["font.family"]="Carlito"
ar=lambda s:s  # matplotlib 3.11 shapes Arabic natively
# ألوان ثيم Telethon الداكن (نفس الديمو)
INK="#F4F7F6"; PAPER="#070908"; LIME="#2EE59D"; GREEN="#2EE59D"; GRAY="#2A3330"; MUTED="#A9B3AF"
pop={"Riyadh":(8591748,"Riyadh"),"Makkah":(8021463,"Makkah"),"Eastern":(5125254,"Eastern"),"Madinah":(2137983,"Madinah"),"Asir":(2024285,"Asir"),"Jazan":(1404997,"Jazan"),"Qassim":(1336179,"Qassim"),"Tabuk":(886036,"Tabuk"),"Hail":(746406,"Hail"),"Jawf":(595822,"Al Jawf"),"Najran":(592300,"Najran"),"Northern":(373577,"Northern Borders"),"Baha":(339174,"Al Baha")}
def key(name):
    n=name.lower()
    for k in pop:
        if k.lower() in n or (k=="Madinah" and "medina" in n) or (k=="Makkah" and "mecca" in n) or (k=="Jawf" and "jouf" in n) or (k=="Baha" and "bahah" in n) or (k=="Jazan" and "jizan" in n) or (k=="Hail" and ("ha'il" in n or "hayel" in n)):
            return k
    raise SystemExit("unmatched "+name)
gj=json.load(open("assets/sau1.geojson"))
cmap=LinearSegmentedColormap.from_list("g",["#151d1a","#1d4a37","#22a06c","#2ee59d"])
norm=Normalize(0,9e6)
fig,ax=plt.subplots(figsize=(10,8.2),dpi=220); fig.patch.set_facecolor(PAPER)
labels=[]
for ft in gj["features"]:
    k=key(ft["properties"]["shapeName"]); v,arname=pop[k]; g=shape(ft["geometry"])
    polys=[g] if g.geom_type=="Polygon" else list(g.geoms)
    for p in polys:
        ax.add_patch(MPoly(list(p.exterior.coords),closed=True,fc=cmap(norm(v)),ec=PAPER,lw=1.6 if k!="Riyadh" else 0,zorder=1))
    if k=="Riyadh":
        for p in polys: ax.add_patch(MPoly(list(p.exterior.coords),closed=True,fc="none",ec=INK,lw=3,zorder=3))
    c=g.representative_point(); labels.append((k,arname,v,c.x,c.y))
off={"Makkah":(0.25,0.45),"Jazan":(0.5,0.1),"Baha":(-0.95,0.05),"Asir":(0.3,0.1)}
for k,arname,v,x,y in labels:
    if k=="Baha": continue
    dx,dy=off.get(k,(0,0)); x+=dx; y+=dy
    big=v>1.3e6
    dark=norm(v)>0.45
    col=PAPER if dark else INK
    if big:
        ax.text(x,y+0.25,ar(arname),ha="center",va="bottom",fontsize=13 if k!="Riyadh" else 15,color=col,fontweight="bold",zorder=4)
        ax.text(x,y-0.05,ar(f"{v/1e6:.1f}M"),ha="center",va="top",fontsize=11.5,color=col,zorder=4)
    else:
        ax.text(x,y,ar(arname),ha="center",va="center",fontsize=9,color=INK if k=="Baha" else MUTED,zorder=4)
ax.autoscale(); ax.set_aspect("equal"); ax.axis("off")
# legend bar
cax=fig.add_axes([0.08,0.08,0.3,0.022]); import numpy as np
cax.imshow(np.linspace(0,1,256)[None,:],aspect="auto",cmap=cmap,extent=[0,9,0,1]); cax.set_yticks([])
cax.set_xticks([0,3,6,9]); cax.set_xticklabels([f"{t}M" for t in [0,3,6,9]],fontsize=10,color=MUTED)
for s in cax.spines.values(): s.set_visible(False)
cax.set_title("Population by region — 2022 census",fontsize=11,color=INK,loc="left")
fig.savefig("assets/map-en.png",bbox_inches="tight",facecolor=PAPER,pad_inches=0.15)

# ---- funnel (stepped waterfall)
steps=[("Prepaid lines",47.7,"68.2M subs × 70%"),("Churn within a year",15.0,"3.1% monthly churn"),("Because of a wrong plan",1.5,"assumption: 10%"),("Kept by Sabbaq",0.30,"assumption: 20%")]
fig,ax=plt.subplots(figsize=(11,5.2),dpi=220); fig.patch.set_facecolor(PAPER); ax.set_facecolor(PAPER)
xs=range(len(steps))
for i,(lab,v,sub) in enumerate(steps):
    last=i==len(steps)-1
    ax.bar(i,v,width=0.56,color=GREEN if last else GRAY,zorder=2)
    txt=f"{v:.1f}M" if v>=1 else f"{int(v*1000)}K"
    ax.text(i,v+1.2,ar(txt),ha="center",va="bottom",fontsize=17,color=INK,fontweight="bold")
    ax.text(i,-3.2,ar(lab),ha="center",va="top",fontsize=14,color=INK)
    ax.text(i,-6.6,ar(sub),ha="center",va="top",fontsize=11.5,color=MUTED)
    if i: ax.annotate("",xy=(i-0.3,steps[i][1]+0.3),xytext=(i-0.7,steps[i-1][1]*0.55),arrowprops=dict(arrowstyle="-|>",color=MUTED,lw=1.2))
ax.set_ylim(-9,55); ax.set_xlim(-0.6,3.6)
ax.axhline(0,color=INK,lw=1)
for s in ax.spines.values(): s.set_visible(False)
ax.set_xticks([]); ax.set_yticks([])
fig.savefig("assets/funnel-en.png",bbox_inches="tight",facecolor=PAPER,pad_inches=0.1)
print("ok")

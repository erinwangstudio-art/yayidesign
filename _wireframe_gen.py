# -*- coding: utf-8 -*-
from xml.sax.saxutils import escape
W,H=1240,1980
P=[]
def add(s):P.append(s)
def rect(x,y,w,h,fill,stroke=None,r=0,sw=1):
    st=f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ''
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}"{st}/>')
def txt(x,y,s,size=16,fill="#1F2330",weight="normal",anchor="start"):
    add(f'<text x="{x}" y="{y}" font-family="PingFang SC, -apple-system, Helvetica, sans-serif" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}">{escape(s)}</text>')
BG="#F6F7FB";CARD="#FFFFFF";BORDER="#E3E6F0";IND="#6366F1";IND2="#4F46E5";LIGHT="#EEF2FF"
TXT="#1F2330";MUT="#6B7280";GREEN="#10B981";AMBER="#F59E0B";PUR="#8B5CF6"
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
rect(0,0,W,H,BG)
txt(60,60,"Yayi Design · DSH 常驻入口 — 页面图 v3(项目 / 设计规范 关系重构)",25,TXT,"bold")
txt(60,92,"核心结论:设计规范 = 全局唯一的「库/源头」,项目 = 引用库的「消费者」(对齐 Figma / MasterGo / Ant Design)。",14,MUT)
def badge(label,x,y,color=IND):
    rect(x,y,30,30,color,r=8);txt(x+15,y+21,label,15,"#FFFFFF","bold","middle")

# =========== 关系模型 ===========
badge("★",60,124,PUR)
txt(102,145,"关系模型",19,TXT,"bold")
rect(60,168,1120,250,CARD,BORDER,r=14)
# global library box
rect(88,196,430,200,LIGHT,"#C7D2FE",r=12)
txt(108,224,"设计规范库(全局,唯一)",16,IND2,"bold")
for i,(k,v) in enumerate([("色彩","#6366F1 / #4F46E5 / #EEF2FF"),("字号","12 / 14 / 16 / 24 / 56"),("圆角","8px / 12px"),("组件","Badge · Button · Input · Select · Table")]):
    txt(108,254+i*28,k,13,TXT,"bold");txt(196,254+i*28,v,13,MUT)
# arrow
rect(560,286,110,40,"#F1F2F7",r=8);txt(615,312,"▲ 引用",14,IND2,"bold","middle")
txt(615,344,"一处修改,所有项目同步",12,MUT,"normal","middle")
# projects
for i,(name,lib) in enumerate([("项目 A · B端组件库","Yayi 靛紫规范"),("项目 B · 灵感广场","Yayi 靛紫规范"),("项目 C · 新项目","（未指定规范）")]):
    x=710+i*158
    rect(x,200,146,194,"#FCFCFE",BORDER,r=10)
    rect(x+18,218,110,40,IND if i<2 else "#CBD5E1",r=8);txt(x+73,244,"画板" if i<2 else "+",14,"#FFFFFF","bold","middle")
    txt(x+73,286,name,12,TXT,"bold","middle")
    txt(x+73,308,("→ "+lib) if i<2 else "点选规范",11,IND2 if i<2 else MUT,"normal","middle")
    txt(x+73,348,"打开编辑器",11,MUT,"normal","middle")
txt(60,452,"↳ 项目里只存「引用哪套规范」的指针,不存规范副本;改规范 → 引用项目提示同步。",14,MUT)

# =========== A 左侧入口 ===========
badge("A",60,492)
txt(102,513,"左侧导航栏 · 固定常驻入口(第一项)",19,TXT,"bold")
rect(60,538,1120,96,CARD,BORDER,r=12)
rect(60,538,300,96,"#F3F4F9",r=12);rect(346,538,2,96,BORDER)
txt(80,566,"深海 Harness",14,TXT,"bold")
rect(76,578,268,34,IND,r=9);txt(96,601,"◆  Yayi Design",14,"#FFFFFF","bold")
txt(380,580,"点左侧第一项 → 主区切换到下方「Yayi Design」工作台",14,MUT)
txt(380,606,"(全局面板,order=-100 排最前;Plugins 固定项仍在底部)",12,MUT)

# =========== B Tab: 项目 ===========
badge("B",60,662)
txt(102,683,"工作台 · Tab 1「项目」",19,TXT,"bold")
rect(60,708,1120,500,CARD,BORDER,r=14)
txt(88,746,"Yayi Design",20,TXT,"bold")
rect(88,768,56,32,IND,r=8);txt(116,790,"项目",14,"#FFFFFF","bold","middle")
rect(152,768,96,32,"#F1F2F7",r=8);txt(200,790,"设计规范",14,MUT,"normal","middle")
rect(1060,768,92,32,LIGHT,r=8);txt(1106,790,"+ 新建",14,IND2,"bold","middle")
rect(88,808,1064,1,BORDER)
rect(88,826,300,34,"#F6F7FB",BORDER,r=9);txt(104,849,"🔍  搜索项目…",13,MUT)
rows=[("Yayi B端组件库","12 画板 · 今天更新","Yayi 靛紫规范",IND),("灵感广场改版","8 画板 · 昨天更新","Yayi 靛紫规范",AMBER),("新项目","0 画板 · 刚创建","未指定规范",GREEN)]
ry=880
for name,meta,lib,col in rows:
    rect(88,ry,1064,98,"#FCFCFE",BORDER,r=10)
    rect(108,ry+20,56,56,col,r=12);txt(136,ry+56,"Y" if lib!="未指定规范" else "+",20,"#FFFFFF","bold","middle")
    txt(184,ry+40,name,16,TXT,"bold")
    txt(184,ry+68,meta,12,MUT)
    # library ref chip
    lc = IND2 if lib!="未指定规范" else MUT
    rect(470,ry+32,200,34,LIGHT if lib!="未指定规范" else "#F1F2F7",r=8)
    txt(570,ry+55,"▣  规范: "+lib,12,lc,"normal","middle")
    rect(876,ry+30,152,38,IND,r=9);txt(952,ry+55,"进入编辑器",13,"#FFFFFF","bold","middle")
    rect(1040,ry+30,86,38,"#F1F2F7",r=9);txt(1083,ry+55,"···",16,MUT,"normal","middle")
    ry+=110

# =========== C Tab: 设计规范 ===========
badge("C",60,1238)
txt(102,1259,"工作台 · Tab 2「设计规范」(全局库管理)",19,TXT,"bold")
rect(60,1284,1120,520,CARD,BORDER,r=14)
txt(88,1322,"设计规范库",19,TXT,"bold")
rect(300,1300,360,34,LIGHT,r=8);txt(480,1323,"▼  Yayi Design 靛紫规范(全局唯一)",13,IND2,"bold","middle")
rect(1016,1300,136,34,IND,r=9);txt(1084,1323,"+ 新建规范库",13,"#FFFFFF","bold","middle")
rect(88,1344,1064,1,BORDER)
# note on sync
rect(88,1360,1064,42,"#FFFBEB","#FDE68A",r=8)
txt(104,1387,"⟳  修改规范后,3 个引用项目将提示「规范已更新,可同步」——对齐 Figma 发布库机制",13,"#92400E","normal")
# tokens
txt(88,1438,"色彩 Color",15,TXT,"bold")
sw=[("#6366F1","primary"),("#4F46E5","hover"),("#4338CA","active"),("#EEF2FF","浅底"),("#E0E7FF","浅边"),("#A5B4FC","禁用")]
sx=88
for col,lab in sw:
    rect(sx,1452,96,48,col,BORDER,r=8);txt(sx+48,1504,col,11,MUT,"normal","middle");txt(sx+48,1520,lab,11,MUT,"normal","middle");sx+=110
txt(88,1556,"字号 Type",15,TXT,"bold")
for i,s in enumerate(["12","14","16","24","56"]):
    x=88+i*96;rect(x,1570,84,34,"#F6F7FB",BORDER,r=8);txt(x+42,1593,s,14,TXT,"normal","middle")
txt(620,1556,"圆角 Radius",15,TXT,"bold")
for i,s in enumerate(["4","8","12","999"]):
    x=620+i*130;rect(x,1570,110,34,"#F6F7FB",BORDER,r=8);txt(x+55,1593,s+"px",14,TXT,"normal","middle")
txt(88,1644,"组件 Components",15,TXT,"bold")
for i,s in enumerate(["Badge","Button","Input","Select","Table","Tabs","Toggle"]):
    x=88+i*148;rect(x,1658,132,34,LIGHT,r=17);txt(x+66,1681,s,13,IND2,"normal","middle")
txt(88,1732,"说明:全局只有一份规范库;项目里只有「引用指针」;改规范 → 引用项目可同步(不是每项目各存一份)。",13,MUT)

txt(60,1952,"— 确认这个「规范是全局库、项目引用它」的关系与页面结构后,我开始写插件代码。",14,IND2,"bold")
add('</svg>')
open("yayi-design-wireframe.svg","w",encoding="utf-8").write("\n".join(P))
print("v3 written, chars:",sum(len(x) for x in P))

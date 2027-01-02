"""Blender -b -Y -P trial/forge.py -- <UAL GLB> <UAL2 GLB> <output GLB>"""
import bpy
import json
import random
import struct
import sys
from pathlib import Path
from math import sin, cos, pi, tau
from mathutils import Vector

first, second, output = map(Path, sys.argv[-3:])
random.seed(72)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(second.resolve()), bone_heuristic='BLENDER')
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for obj in list(bpy.data.objects):
    if obj != rig:
        bpy.data.objects.remove(obj, do_unlink=True)
rig.animation_data_clear()
rig.name = 'Hunter'
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bones = rig.data.edit_bones
# The gloves are closed around the grip. Remove finger and leaf joints.
for name in list(bones.keys()):
    if name.startswith(('index','middle','ring','pinky','thumb','ball_leaf')):
        bones.remove(bones[name])
def pivot(name,parent,x,y,z):
    bone = bones.new(name)
    bone.parent = bones[parent]
    bone.head = (x,y,z)
    bone.tail = (x,y,z+.1)
pivot('lamp','pelvis',.172,.152,.991)
pivot('curls','Head',0,.01,1.675)
pivot('coat_l','pelvis',.09,.04,.96)
pivot('coat_r','pelvis',-.09,.04,.96)
bpy.ops.object.mode_set(mode='OBJECT')
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
rig.data.pose_position = 'REST'

navy='20324b'
wax='304862'
dark='161d2b'
leather='503830'
hide='785038'
brass='ae814a'
gold='d6ad70'
teal='37645e'
edge='263f45'
verts, faces, weights, colors = [], [], [], []
def vertex(p,b,c,f=1):
    verts.append(p)
    weights.append({b:1} if isinstance(b,str) else b)
    rgb=tuple(min(1,(v/255)**2.2*f) for v in bytes.fromhex(c))
    colors.append((*rgb,1))
    return len(verts)-1

def surface(rows,wrap=True):
    for a,b in zip(rows,rows[1:]):
        for i in range(0 if wrap else 1,len(a)):
            faces.append((a[i-1],a[i],b[i],b[i-1]))

def loft(b,c,rings,n=12,x=0,y=0):
    rows=[]
    for z,w,d,*off in rings:
        X,Y=off or (x,y)
        rows.append([vertex((X+w*cos(i*tau/n),Y+d*sin(i*tau/n),z),b(z) if callable(b) else b,c,random.uniform(.82,1.13)) for i in range(n)])
    surface(rows)
    faces.extend((tuple(reversed(rows[0])),tuple(rows[-1])))

def oval(b,c,x,y,z,w,d,h,n=9):
    loft(b,c,[(z+h*a,w*r,d*r) for a,r in [(-.98,.2),(-.58,.85),(.03,1),(.72,.74),(.99,.23)]],n,x,y)

def cord(b,c,points,n=6):
    path=[Vector(p[:3]) for p in points]
    rows=[]
    u=Vector((0,0,1))
    for j,(center,p) in enumerate(zip(path,points)):
        tangent=(path[min(j+1,len(path)-1)]-path[max(0,j-1)]).normalized()
        if abs(u.dot(tangent))>.97:
            u=Vector((1,0,0))
        v=tangent.cross(u).normalized()
        u=v.cross(tangent)
        rows.append([vertex(center+p[3]*(cos(i*tau/n)*u+sin(i*tau/n)*v),b,c) for i in range(n)])
    surface(rows)
    faces.extend((tuple(reversed(rows[0])),tuple(rows[-1])))

def spine(z):
    keys=[(.95,'pelvis'),(1.09,'spine_01'),(1.24,'spine_02'),(1.4,'spine_03')]
    for (a,start),(b,end) in zip(keys,keys[1:]):
        if z<b:
            t=max(0,(z-a)/(b-a))
            return {start:1-t,end:t}
    return 'spine_03'

loft(spine,navy,[(.827,.186,.13),(.91,.209,.154),(.99,.191,.14),(1.08,.181,.137),(1.12,.204,.15),(1.14,.19,.148),(1.28,.238,.16),(1.386,.26,.166),(1.455,.23,.147),(1.51,.115,.106)],16)
loft('pelvis',leather,[(.948,.218,.173),(.963,.225,.177),(1.024,.209,.168),(1.033,.202,.16)],16)
for z,w,d in [(.961,.226,.179),(1.018,.214,.172)]:
    loft('pelvis',hide,[(z,w,d),(z+.006,w,d)],16)
for i in range(9):
    a=pi*i/8
    oval('pelvis',brass,.221*cos(a),.173*sin(a),.99,.008,.007,.008,5)
# Cross belt follows the torso, with a folded brass clasp.
for side in [-1,1]:
    def strap(t,u):
        return (-.36*t+.18-u*.033,side*(.139+.043*sin(pi*t)-.018*abs(u)),1.039+.421*t-.031*u)
    for left,right,c in [(-1,-.84,hide),(-.84,.84,leather),(.84,1,hide)]:
        surface([[vertex(strap(i/12,u),spine(strap(i/12,u)[2]),c) for u in [left,right]] for i in range(13)],False)
for a,b in [((-.06,1.25),(0,1.316)),((0,1.316),(.061,1.255)),((.061,1.255),(0,1.19)),((0,1.19),(-.06,1.25))]:
    cord('spine_02',brass,[(a[0],.186,a[1],.008),(b[0],.186,b[1],.008)],5)
# Rolled collar and folded hood.
loft('spine_03',wax,[(1.36,.146,.119),(1.46,.242,.184),(1.532,.179,.17),(1.559,.121,.136)])
loft('spine_03',navy,[(1.299,.039,.037,0,.148),(1.35,.124,.065,0,.139),(1.41,.193,.103,0,.118),(1.501,.211,.12,0,.106),(1.554,.144,.082,0,.082)])
for i in range(2):
    cord('spine_03',('182639','415673')[i],[(.193*t,.24-.12*t*t,1.41+.101*abs(t)+i*.019,.017-i*.008) for t in [-1,-.65,-.28,0,.28,.65,1]])
loft('neck_01',dark,[(1.49,.109,.11),(1.582,.1,.104)])
skin='a66746'
loft('Head',skin,[(1.531,.052,.079,0,-.038),(1.574,.086,.102,0,-.023),(1.651,.11,.115,0,-.014),(1.754,.104,.11),(1.798,.068,.07)])
oval('Head',skin,0,-.128,1.632,.02,.025,.031)
for s in [-1,1]:
    oval('Head',skin,.104*s,0,1.642,.017,.024,.038)
    cord('Head',dark,[(s*.024,-.129,1.658,.005),(s*.074,-.105,1.665,.008)])
    oval('Head',dark,s*.091,-.042,1.68,.02,.036,.048)
oval('Head','181921',0,.013,1.716,.136,.144,.142,14)
# Layered, wind-swept curled locks. Keep the roots on the scalp.
for i in range(54):
    a=i*2.4
    t=i/54
    r=.119*(1-.43*t)
    x,y=r*sin(a),r*cos(a)
    z=1.675+.15*t+min(0,y)*-.51
    length=random.uniform(.067,.126)
    c=random.choice(['191a22','161820','232430','292833','191c25'])
    cord('curls',c,[(x*.8,y-.036,z-.023,.036),(x,y,z+.013,.044),(x+.018,y+length*.39,z+.031,.036),(x+.042,y+length*.76,z+.016,.024),(x+.079,y+length,z+.029,.013),(x+.089,y+length+.005,z+.048,.002)],6)
# Overlapping patinated plates with a folded chevron at each lower edge.
def plate(b,center,length,radius,axis,s=1,dome=False):
    x,y,z=center
    profile=[(-.86,.48,edge),(-.64,.72,teal),(-.32,.93,teal),(0,1,teal)] if dome else [(-.42,.84,edge),(-.34,.9,teal),(0,.96,teal)]
    profile += [(.71,1,teal),(.77,1.005,brass),(.89,1.025,gold),(.95,1.03,brass),(1,.99,edge),(1,.84,edge)]
    rows=[]
    for h,r,c in profile:
        row=[]
        for i in range(16):
            a=tau*i/16
            tip=(1-abs(sin(a)))**3
            along=length*(h+.46*tip*max(0,h))
            u=radius*r*cos(a)
            v=radius*r*sin(a)
            p=(x+s*along,y+u,z+v) if axis=='arm' else (x+v,y+u,z-along)
            tone=random.uniform(.7,1.26) if c==teal else random.uniform(.87,1.1)
            row.append(vertex(p,b,random.choice(['447376','458481','356568','436b67','597f75']) if c==teal else c,tone))
        rows.append(row)
    surface(rows)
    faces.append(tuple(reversed(rows[0])))
for s,suffix in [(1,'_l'),(-1,'_r')]:
    arm,fore,hand,thigh,calf,foot,tail=[name+suffix for name in ['upperarm','lowerarm','hand','thigh','calf','foot','coat']]
    def sleeve(b,c,rings):
        cord(b,c,[(s*x,.065,1.441,r) for x,r in rings],12)
    sleeve(arm,navy,[(.114,.061),(.19,.109),(.26,.108),(.34,.085),(.36,.097),(.39,.081),(.407,.091),(.45,.077),(.48,.079),(.51,.054)])
    sleeve(fore,wax,[(.417,.043),(.47,.077),(.49,.089),(.52,.087),(.55,.088),(.59,.076),(.705,.05)])
    sleeve(fore,leather,[(.532,.083),(.548,.084),(.706,.056),(.761,.053)])
    sleeve(fore,brass,[(.712,.061),(.727,.059)])
    for i in reversed(range(3)):
        plate(fore,(s*(.542+i*.062),.065,1.441),.061,.102-i*.013,'arm',s)
    # Pauldrons and articulated lames.
    plate(arm,(s*.279,.065,1.443),.084,.133,'arm',s)
    plate(arm,(s*.188,.065,1.455),.104,.151,'arm',s,True)
    oval(arm,brass,s*.207,.211,1.451,.016,.009,.016,7)
    oval(hand,'32282a',s*.788,.065,1.44,.076,.064,.057)
    for i in range(4):
        y=.024+i*.028
        cord(hand,'443230',[(s*.797,y,1.47,.019),(s*.849,y,1.456,.019),(s*.848,y,1.404,.018),(s*.811,y,1.395,.015)],6)
    cord(hand,'503935',[(s*.749,.032,1.437,.023),(s*.774,.011,1.397,.023),(s*.813,.026,1.396,.019)],7)
    x=s*.089
    loft(thigh,'2d303d',[(.484,.072,.077),(.53,.086,.084),(.573,.084,.093),(.602,.093,.092),(.655,.082,.086),(.799,.103,.119),(.921,.103,.113),(.97,.062,.07)],10,x)
    loft(calf,leather,[(.09,.059,.062,x,.033),(.15,.063,.071,x,.028),(.34,.083,.086,x,.016),(.451,.081,.082,x,0),(.509,.086,.084,x,0),(.56,.067,.068,x,0)],10)
    for i in reversed(range(4)):
        plate(calf,(x,.006+i*.007,.464-i*.082),.088,.103-i*.009,'shin')
    loft(foot,'392e2b',[(.015,.082,.144,x,-.036),(.06,.081,.146,x,-.038),(.083,.075,.132,x,-.032),(.121,.065,.079,x,.023),(.161,.059,.066,x,.031)],10)
    loft(foot,'191c24',[(.001,.077,.14),(.013,.085,.151),(.039,.084,.15)],10,x,-.037)
    loft(foot,hide,[(.097,.072,.09),(.123,.071,.085)],10,x,.019)
    # The slit opens behind each thigh. Two extra rows keep the hem weighted.
    rows=[]
    for t in (0,.13,.32,.55,.72,.88,.936,.956,1):
        row=[]
        for i in range(19):
            u=i/18
            a=-.6+.7*t+u*(2.23-.67*t)
            fold=sin(u*5*pi+t*.78)*.105*t
            x=s*(cos(a)*(.207+.224*t)*(1+fold)+.017*t**2)
            y=sin(a)*(.148+.161*t)*(1+fold)+.015+.086*t*t
            z=.97-t*(.465+.13*u+.023*sin(3*pi*u)+.021*s*u)
            w=min(1,t*3.5)
            row.append(vertex((x,y,z),{'pelvis':1-w,tail:w},'334760' if t==.936 else navy if t<.95 else '26384e',random.uniform(.81,1.12)*(1+fold*2)))
        rows.append(row)
    surface(rows,False)

# Hinged oil lamp. The flame and aura use the game's live light.
x,y=.172,.152
cord('lamp',brass,[(x-.042,y,.919,.008),(x-.039,y,.971,.009),(x,y,.992,.01),(x+.039,y,.971,.009),(x+.042,y,.919,.008)])
loft('lamp',brass,[(.873,.082,.082),(.89,.088,.088),(.929,.049,.049),(.944,.029,.029)],8,x,y)
for z in [.731,.8,.875]:
    loft('lamp',gold,[(z,.081,.081),(z+.012,.082,.082)],8,x,y)
for i in range(8):
    a=tau*i/8
    cord('lamp',brass,[(x+.074*cos(a),y+.074*sin(a),z,.007) for z in [.734,.884]],5)
loft('lamp',brass,[(.707,.039,.039),(.729,.081,.081),(.737,.078,.078)],8,x,y)
mesh=bpy.data.meshes.new('Drowned Shore')
mesh.from_pydata(verts,[],faces)
mesh.update()
obj=bpy.data.objects.new('Oilskin',mesh)
bpy.context.collection.objects.link(obj)
obj.parent=rig
obj.modifiers.new('Skeleton','ARMATURE').object=rig
groups={b.name:obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
for i,blend in enumerate(weights):
    for name,value in blend.items():
        if value>0:
            groups[name].add([i],value,'REPLACE')
color=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
for v,c in zip(color.data,colors):
    v.color=c
for f in mesh.polygons:
    f.use_smooth=True
bpy.ops.export_scene.gltf(filepath=str(output.resolve()),export_animations=False,
                          export_vertex_color='ACTIVE',export_materials='NONE',
                          export_all_vertex_colors=True,export_normals=False)

# Preserve the original 30 Hz quaternion samples. Both sets have the same bind
# orientations but the first uses Rigify names. No source mesh data is copied.
def read(path):
    data=path.read_bytes()
    end=20+struct.unpack_from('<I',data,12)[0]
    return json.loads(data[20:end]),bytearray(data[end+8:])

doc,buffer=read(output)
nodes={node['name']:i for i,node in enumerate(doc['nodes'])}
doc['animations']=[]
names={'DEF-hips':'pelvis','DEF-spine.001':'spine_01','DEF-spine.002':'spine_02',
       'DEF-spine.003':'spine_03','DEF-head':'Head','DEF-neck':'neck_01'}
for old,new in zip(('shoulder','upper_arm','forearm','hand','thigh','shin','foot','toe'),
                   ('clavicle','upperarm','lowerarm','hand','thigh','calf','foot','ball')):
    for side in 'LR':
        names['DEF-'+old+'.'+side]=new+'_'+side.lower()

def transfer(path,clips):
    src,data=read(path)
    copied={}
    def copy(i):
        if i not in copied:
            a=src['accessors'][i].copy()
            view=src['bufferViews'][a['bufferView']].copy()
            start=view.get('byteOffset',0)
            view['byteOffset']=len(buffer)
            buffer.extend(data[start:start+view['byteLength']])
            a['bufferView']=len(doc['bufferViews'])
            doc['bufferViews'].append(view)
            copied[i]=len(doc['accessors'])
            doc['accessors'].append(a)
        return copied[i]
    for a in src['animations']:
        if a['name'] not in clips:
            continue
        out={'name':a['name'],'samplers':[],'channels':[]}
        for c in a['channels']:
            target=c['target']
            name=src['nodes'][target['node']]['name']
            name=names.get(name,name)
            if name not in nodes or target['path']=='scale':
                continue
            if target['path']=='translation' and name not in ('root','pelvis'):
                continue
            sampler=a['samplers'][c['sampler']]
            out['channels'].append({'sampler':len(out['samplers']),
                                    'target':{'node':nodes[name],'path':target['path']}})
            out['samplers'].append({k:copy(sampler[k]) for k in ('input','output')})
        doc['animations'].append(out)
transfer(first,['Idle_Loop','Sprint_Loop','Jump_Start','Jump_Loop','Jump_Land','Roll'])
transfer(second,['Sword_Regular_Combo','TreeChopping_Loop'])
doc['buffers'][0]['byteLength']=len(buffer)
doc['asset']['copyright']='Original hunter. Rig and motion by Quaternius, CC0 1.0.'
meta=json.dumps(doc,separators=(',',':')).encode()
meta+=b' '*(-len(meta)%4)
output.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(buffer),len(meta),b'JSON')+
                   meta+struct.pack('<I4s',len(buffer),b'BIN\0')+buffer)

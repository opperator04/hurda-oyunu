# Poly Haven (CC0) kaplama, model ve gökyüzü indirir: python3 araclar/varlik-indir.py
import json,subprocess,urllib.request,pathlib,sys
K=pathlib.Path(__file__).resolve().parent.parent; H=K/'ham'; V=K/'varliklar'
def get(u):
    r=urllib.request.Request(u,headers={'User-Agent':'asset-fetch/1.0'}); return urllib.request.urlopen(r,timeout=120).read()
TEX={'asfalt':'asphalt_02','beton':'concrete_floor_worn_001','betonDuvar':'concrete_wall_008','cim':'leafy_grass','kuruCim':'sparse_grass','toprak':'dirt','cakil':'gravel_floor_02','kaya':'rock_face_03','sivaBeyaz':'white_plaster_02','sivaSari':'yellow_plaster','tugla':'brick_wall_10','kiremit':'clay_roof_tiles_02','ahsap':'weathered_brown_planks','tasDuvar':'stacked_stone_wall','yol':'worn_asphalt','kuruToprak':'dry_ground_01','bozkir':'withered_grass','ucurum':'aerial_rocks_02','sivaEski':'worn_plaster_wall','parke':'cobblestone_floor_04'}
IKIK={'asfalt','yol','bozkir','toprak','kuruToprak'}   # yakından görülen zeminler 2K
info=json.loads(get('https://api.polyhaven.com/assets?type=textures')); boy={}
for ad,i in TEX.items():
    boy[ad]=round(max(info[i].get('dimensions',[2000]))/1000,2)
    f=json.loads(get(f'https://api.polyhaven.com/files/{i}'))
    for tur,k in {'renk':'Diffuse','normal':'nor_gl','arm':'arm'}.items():
        o=V/f'{ad}_{tur}.webp'
        if o.exists(): continue
        s=f[k]['2k' if ad in IKIK and tur!='arm' else '1k']['jpg']['url']; j=H/f'{ad}_{tur}.jpg'; j.write_bytes(get(s))
        q={'renk':'80','normal':'86','arm':'70'}[tur]; sz=['-resize','512','512'] if tur=='arm' else []
        subprocess.run(['cwebp','-quiet','-q',('62' if ad in IKIK and tur!='arm' else q),*sz,str(j),'-o',str(o)],check=True)
    print(ad,i,boy[ad])
for i in ['concrete_road_barrier_02','Barrel_01','old_tyre','street_lamp_01']:
    f=json.loads(get(f'https://api.polyhaven.com/files/{i}'))['gltf']['1k']['gltf']; d=H/i; d.mkdir(exist_ok=True)
    (d/'m.gltf').write_bytes(get(f['url']))
    for p,x in f['include'].items():
        (d/p).parent.mkdir(parents=True,exist_ok=True); (d/p).write_bytes(get(x['url']))
    print(i)
f=json.loads(get('https://api.polyhaven.com/files/kloofendal_48d_partly_cloudy_puresky'))['hdri']
(V/'gok.hdr').write_bytes(get(f['1k']['hdr']['url'])); (H/'gok4k.hdr').write_bytes(get(f['4k']['hdr']['url']))
json.dump(boy,open(V/'boylar.json','w'))

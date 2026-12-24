# 실행: BLENDER_USER_RESOURCES=$(mktemp -d) /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P tools/prepare_models.py [-- 이름 ...]
# assets/models/ 의 NASA 모형을 public/probes/<이름>.glb 로 바꾼다(Blender 5.3). 이름을 주면 그것만 다시 만든다.
# 결과: +y 가 주 안테나(파커는 방열판 바깥쪽), 원점은 본체 중심, 가장 먼 점까지의 거리 1. BLENDER_USER_RESOURCES 는 사용자의 Blender 설정을 건드리지 않으려는 것이다.
import json, struct, sys
from math import pi
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'assets/models', ROOT / 'public/probes'

# 원본마다 다른 것은 전부 이 표에 있다. 이름: (파일, 안테나를 +Z 로 세우는 X축 회전(도), 회전한 뒤 본체 중심의 높이, 지울 물체, 두께 없는 판이라 양면으로 두는 재질)
#   Blender 의 +Z 가 GLB 의 +y 가 된다. 안테나 축은 모든 원본에서 원점을 지나므로 중심은 높이만 옮긴다.
#   _root: 원본에 딸려 온 1×1×1 상자. 보이저는 본체 밑으로 삐져나온다.
#   Foil_trans: 유성체 검출기의 망원경 넷을 덮는 투명막. 투명도가 원본에서 빠져 흰 판으로 나온다.
#   dish_top_2: 알파가 0 이라 원래 보이지 않는 겹판
MODELS = {
    'voyager': ('Voyager Probe (B).glb', 0, 0, ['_root'], []),
    'pioneer': ('Pioneer 10.glb', 90, -0.65, ['Foil_trans'], ['RTG_AO_new']),
    'newhorizons': ('New_Horizons.glb', 0, 0, ['_root'], []),
    'cassini': ('Cassini-Huygens (A).glb', 0, -0.7, ['_root'], ['plastic_dark', 'aluminum']),
    'juno': ('Juno (A).glb', 0, -0.7, ['dish_top_2_Geometry-Mesh.003'], ['tex_01']),
    'parker': ('Parker Solar Probe.glb', 90, 0, ['_root'], []),
}
# 같은 태양 전지 그림을 두 장 담은 원본(주노)에서 한 장만 쓴다
SAME = {'shiny_panels': 'solar_panels'}
# 금속이던 금박을 비금속으로 바꾸면 원본 색(1, 0.66, 0.08)은 노란 플라스틱처럼 보인다(뉴허라이즌스. 다른 금박은 그림이 색을 정한다)
GOLD = (0.72, 0.43, 0.11, 1)
MAX_BYTES, MAX_TRIS, MAX_TEXTURE = 1_500_000, 60_000, 1024


def fix_material(m, thin):
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs
    # 원본은 대개 양면이라, 앱의 로그 깊이와 안티에일리어싱이 겹치면 뒤쪽 면이 비쳐 흰 접시에 어두운 점이 많이 생긴다
    m.use_backface_culling = m.name not in thin
    # 환경 지도가 없어 금속은 검게 나온다
    if p['Metallic'].default_value > 0:
        p['Metallic'].default_value, p['Base Color'].default_value = 0, GOLD
    p['Roughness'].default_value = max(p['Roughness'].default_value, 0.5)
    # 기본값으로 되돌려야 KHR_materials_specular·ior 확장이 붙지 않는다
    p['IOR'].default_value, p['Specular IOR Level'].default_value, p['Specular Tint'].default_value = 1.5, 0.5, (1, 1, 1, 1)
    for link in list(p['Alpha'].links):
        m.node_tree.links.remove(link)
    p['Alpha'].default_value = 1
    # 검은 도료도 4% 는 되비춘다. 원본의 0.5~0.7% 는 검은 하늘에서 구멍처럼 보인다
    p['Base Color'].default_value = [max(c, 0.04) for c in p['Base Color'].default_value]


def build(name):
    file, turn, height, drop, thin = MODELS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SRC / file))
    missing = set(drop) - {o.name for o in bpy.data.objects}
    assert not missing, f'{name}: 지울 물체가 원본에 없다 {missing}'
    assert set(thin) <= {m.name for m in bpy.data.materials}, f'{name}: 양면으로 둘 재질이 원본에 없다 {thin}'
    parts = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in drop]
    place = Matrix.Translation((0, 0, -height)) @ Matrix.Rotation(turn * pi / 180, 4, 'X')
    worlds = [place @ o.matrix_world for o in parts]
    far = max((w @ v.co).length for o, w in zip(parts, worlds) for v in o.data.vertices)
    for o, w in zip(parts, worlds):
        o.parent = None
        o.animation_data_clear()
        o.matrix_world = Matrix.Scale(1 / far, 4) @ w
    for o in [o for o in bpy.data.objects if o not in parts]:
        bpy.data.objects.remove(o)
    for old, new in SAME.items():
        if old in bpy.data.materials:
            bpy.data.materials[old].user_remap(bpy.data.materials[new])
    for m in {s.material for o in parts for s in o.material_slots}:
        fix_material(m, thin)
    for image in bpy.data.images:
        if max(image.size) > MAX_TEXTURE:
            k = MAX_TEXTURE / max(image.size)
            image.scale(round(image.size[0] * k), round(image.size[1] * k))
    # 그림을 쓰지 않는 부품은 uv 를 버려 따로 합친다(파커가 크기 한도를 넘는다)
    plain = [o for o in parts if not any(n.type == 'TEX_IMAGE' for s in o.material_slots for n in s.material.node_tree.nodes)]
    for o in plain:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    for group in filter(None, (plain, [o for o in parts if o not in plain])):
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
        bpy.ops.object.transform_apply()
    out = OUT / f'{name}.glb'
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_image_format='JPEG', export_image_quality=80, export_jpeg_quality=80,
                              export_animations=False, export_materials='EXPORT', export_vertex_color='NONE', export_all_vertex_colors=False)
    print(f'{name}: 원본 단위로 가장 먼 점 {far:.3f}, {check(name, out)}')


def check(name, path):
    """내보낸 파일을 다시 읽어 DESIGN.md 의 규약을 지켰는지 본다."""
    data = path.read_bytes()
    size = struct.unpack('<I', data[12:16])[0]
    g, binary = json.loads(data[20:20 + size]), data[28 + size:]
    tris = sum(g['accessors'][p['indices']]['count'] // 3 for m in g['meshes'] for p in m['primitives'])
    assert len(data) <= MAX_BYTES, f'{name}: {len(data)}바이트'
    assert tris <= MAX_TRIS, f'{name}: 삼각형 {tris}개'
    assert not g.get('extensionsUsed'), f'{name}: 확장 {g["extensionsUsed"]}'
    assert not {'cameras', 'animations', 'skins'} & g.keys() and not any({'matrix', 'rotation', 'scale', 'translation'} & n.keys() for n in g['nodes'])
    assert all(m['pbrMetallicRoughness'].get('metallicFactor') == 0 and m.get('alphaMode', 'OPAQUE') == 'OPAQUE' for m in g['materials'])
    far = 0
    for p in [p for m in g['meshes'] for p in m['primitives']]:
        a = g['accessors'][p['attributes']['POSITION']]
        v = g['bufferViews'][a['bufferView']]
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        far = max(far, *(Vector(x).length for x in struct.iter_unpack('<3f', binary[start:start + 12 * a['count']])))
    assert abs(far - 1) < 1e-3, f'{name}: 가장 먼 점 {far}'
    for i in g.get('images', []):
        assert i['mimeType'] == 'image/jpeg', f'{name}: {i}'
    return f'{len(data) / 1e6:.2f}MB, 삼각형 {tris}개, 재질 {len(g["materials"])}개, 그림 {len(g.get("images", []))}장'


OUT.mkdir(parents=True, exist_ok=True)
for n in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else MODELS):
    build(n)

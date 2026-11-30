# Open-Source 3D Models, PBR Materials & HDRI Licenses

All heavy 3D glTF/GLB assets and HDRI environments across the 20 Three.js PBR games are streamed directly over public HTTPS CDNs (`dl.polyhaven.org`, `cdn.jsdelivr.net`), with tiny local same-origin Draco decoder & instant-load starter cars bundled for zero-latency startup.

## 1. Poly Haven (CC0 1.0 Public Domain)
Source: https://polyhaven.com/ (served via `https://dl.polyhaven.org/file/ph-assets/`)
- **3D Models**: `bolt_action_rifle_7_62`, `service_pistol`, `dartboard`, `antique_katana_01`, `antique_estoc`, `Lantern_01`, `brass_diya_lantern`, `Ukulele_01`, `WoodenTable_01`, `WoodenChair_01`, `bar_chair_round_01`, `concrete_road_barrier`, `Barrel_01`, `Barrel_02`, `wooden_military_crate`, `ammo_box`, `metal_jerrycan_green`, `wine_bottles_01`, `caged_hanging_light`, `coastal_cliff_01`, `coast_rocks_01`, `boulder_01`, `namaqualand_cliff_01`, `namaqualand_cliff_02`, `namaqualand_boulder_02`
- **PBR Texture Sets**: `hangar_concrete_floor`, `precast_concrete_wall`, `wood_plank_wall`, `wood_floor_deck`, `wood_table_001`, `plank_flooring_04`, `laminate_floor_02`, `fine_grained_wood`, `dark_wooden_planks`, `brick_wall_001`, `rusty_metal_02`, `coast_sand_01`, `red_laterite_soil_stones`, `aerial_grass_rock`, `grass_path_2`, `snow_02`
- **HDRI Environments**: `alps_field`, `kloofendal_48d_partly_cloudy_puresky`, `syferfontein_18d_clear_puresky`, `industrial_sunset_02_puresky`, `belfast_sunset_puresky`, `billiard_hall`, `gym_entrance`, `music_hall_01`, `neon_photostudio`, `snowy_park_01`, `small_hangar_01`, `wooden_lounge`, `fireplace`, `dikhololo_night`

## 2. Three.js Official Examples (MIT License)
Source: https://github.com/mrdoob/three.js (`cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/`)
- `ferrari.glb` (Ferrari 458 Italia PBR Supercar — `kart-racing/`)
- `Soldier.glb`, `RobotExpressive.glb`, `Parrot.glb`, `Flamingo.glb`, `Stork.glb`

## 3. Quaternius Ultimate Packs (CC0 1.0 Public Domain)
Source: https://quaternius.com/ (via `cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/`)
- **Military & Vehicles**: `tank_pack/Tank.glb`, `tank_pack/Tank3.glb`, `ships_pack/CruiseShip.glb`, `ships_pack/Lifeboat.glb`, `ships_pack/Boat.glb`, `ships_pack/BoatWSail.glb`, `modular_sci_fi_guns_pack/AR_3.glb`
- **Fishing & Marine**: `cute_fish_pack/FishingRod_Lvl2.glb`, `cute_fish_pack/Dock_Wide.glb`, `cute_fish_pack/Boat.glb`, `cute_fish_pack/Clownfish.glb`, `cute_fish_pack/BlueTang.glb`, `cute_fish_pack/CoralGrouper.glb`, `cute_fish_pack/Anglerfish.glb`, `cute_fish_pack/ButterflyFish.glb`, `cute_fish_pack/BlueGoldfish.glb`
- **Nature & Crops**: `nature_pack/PalmTree_1.glb`, `nature_pack/PineTree_1.glb`, `nature_pack/PineTree_2.glb`, `nature_pack/BirchTree_1.glb`, `nature_pack/Rock_1.glb`, `nature_pack/Rock_2.glb`, `crops_pack/Bamboo_1.glb`, `crops_pack/Cactus_1.glb`, `crops_pack/Cactus_2.glb`
- **Medieval & Combat**: `medieval_weapons_pack/Bow_Wooden.glb`, `medieval_weapons_pack/Bow_Golden.glb`, `medieval_weapons_pack/Arrow.glb`, `medieval_weapons_pack/Sword.glb`, `medieval_weapons_pack/Sword_Golden.glb`, `medieval_weapons_pack/Shield_Celtic_Golden.glb`, `single_knight_pack/KnightCharacter.glb`, `single_knight_pack/Katana.glb`, `medieval_village_pack/Cart.glb`, `medieval_village_pack/Fence.glb`, `medieval_village_pack/Bonfire_Lit.glb`, `medieval_village_pack/House_1.glb`
- **Sci-Fi & Cyberpunk**: `modular_sci_fi/Column_1.glb`, `modular_sci_fi/Column_2.glb`, `modular_sci_fi/Details_Hexagon.glb`, `cyberpunk_pack/Light_Street_1.glb`, `cyberpunk_pack/Light_Square.glb`

## 4. Poimandres / Kenney Market Assets (CC0 1.0 Public Domain)
Source: https://github.com/pmndrs/market-assets (`cdn.jsdelivr.net/gh/pmndrs/market-assets@main/files/models/`)
- **Vehicles & Water**: `helicopter`, `boat-small`, `paddle`, `formation-rock`, `formation-large-rock`, `race-car` & `race-futrure` (cached locally in `assets/3d/kart-racing/`)
- **Fruits, Kitchen & Props**: `watermelon`, `pineapple`, `apple`, `apple-half`, `orange`, `lemon`, `lemon-half`, `pear`, `pear-half`, `coconut`, `coconut-half`, `avocado`, `avocado-half`, `banana`, `strawberry`, `cannon-ball`, `frying-pan`, `pancakes`, `waffle`, `egg-cooked`, `cutting-board-japanese`, `cooking-knife-chopping`, `carrot`, `tomato`, `broccoli`, `onion`, `paprika`, `soda-bottle`, `bottle-ketchup`, `bottle-oil`, `glass`, `cup-tea`, `soda-can`, `table`
- **Frontier & Music**: `barn`, `pirate-captain`, `guitar`, `les-paul`

## 5. Aircraft, Glider & Drone Models (CC-BY 4.0)
Source: https://github.com/srcejon/sdrangel-3d-models (`cdn.jsdelivr.net/gh/srcejon/sdrangel-3d-models@main/`)
- `f15.glb` — "McDonnell Douglas F-15 Eagle" by PolyDucky (https://skfb.ly/6QWGp), CC-BY 4.0
- `drone.glb` — "S9 Mini Drone" by BlueMesh (https://skfb.ly/6zyDP), CC-BY 4.0
- `glider.glb` — "ASK 21 Mi" Sailplane Glider by helijah (FlightGear / sdrangel-3d-models), CC-BY 4.0

## 6. Google Draco 3D Mesh Decoder (Apache-2.0 License)
Source: https://github.com/google/draco (bundled from Three.js `r187` in `shared/draco/`)
- `shared/draco/draco_wasm_wrapper.js`, `shared/draco/draco_decoder.wasm`

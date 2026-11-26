(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  function box(minX, minY, minZ, maxX, maxY, maxZ, tex = 'sandstone', opts = {}) {
    return {
      minX, minY, minZ, maxX, maxY, maxZ,
      tex,
      penetrable: opts.penetrable !== undefined ? opts.penetrable : (tex === 'crate' || tex === 'metal'),
      penFactor: opts.penFactor !== undefined ? opts.penFactor : (tex === 'crate' ? 0.52 : tex === 'metal' ? 0.32 : 0),
      color: opts.color || [1, 1, 1, 1],
      uvScale: opts.uvScale,
      stretchUV: opts.stretchUV !== undefined ? opts.stretchUV : (tex === 'crate'),
      isFloor: !!opts.isFloor,
    };
  }

  /**
   * Builds de_sandstorm: a classic Dust2-inspired 96m x 96m tactical arena.
   * South (+Z) = T Spawn | North (-Z) = CT Spawn | East (+X) = Site A | West (-X) = Site B
   */
  function createSandstormMap() {
    const blocks = [];

    // 1. Main Desert Courtyard Floor & Perimeter Outer Walls
    blocks.push(box(-48, -0.5, -48, 48, 0, 48, 'floor', { isFloor: true, uvScale: 0.28 }));
    blocks.push(box(-49, 0, -49, 49, 8.5, -48, 'sandstone')); // North wall
    blocks.push(box(-49, 0, 48, 49, 8.5, 49, 'sandstone'));   // South wall
    blocks.push(box(-49, 0, -48, -48, 8.5, 48, 'sandstone')); // West wall
    blocks.push(box(48, 0, -48, 49, 8.5, 48, 'sandstone'));   // East wall

    // 2. T Spawn Courtyard Cover & Framing Arches (South: z = 28..48)
    blocks.push(box(-12, 0, 34, -9, 1.5, 37, 'crate'));
    blocks.push(box(9, 0, 33, 12, 1.5, 36, 'crate'));
    blocks.push(box(-16, 0, 26, -6, 6.0, 28, 'sandstone')); // T Mid Left divider
    blocks.push(box(6, 0, 26, 16, 6.0, 28, 'sandstone'));   // T Mid Right divider
    // Overhead lintel above T Mid arch
    blocks.push(box(-6, 4.2, 26, 6, 6.0, 28, 'sandstone'));

    // 3. Central Mid Corridor & Iconic Mid Double Doors
    // Left Mid wall (separates Mid from B Tunnels / Mid-B Split)
    // Gap at z = 4..12 for Mid-to-B Connector!
    blocks.push(box(-16, 0, 12, -14, 6.0, 26, 'sandstone'));
    blocks.push(box(-16, 0, -24, -14, 6.0, 4, 'sandstone'));
    blocks.push(box(-16, 3.8, 4, -14, 6.0, 12, 'sandstone')); // Archway header

    // Right Mid wall (separates Mid from A Long, with Short A Catwalk stairs/opening)
    // Gap at z = -12..-2 for Short A access!
    blocks.push(box(14, 0, -2, 16, 6.0, 26, 'sandstone'));
    blocks.push(box(14, 0, -28, 16, 6.0, -12, 'sandstone'));
    blocks.push(box(14, 3.8, -12, 16, 6.0, -2, 'sandstone'));

    // Mid Xbox / Palm cover crate
    blocks.push(box(-2.2, 0, 4, 2.2, 1.45, 7.5, 'crate'));
    blocks.push(box(-1.6, 1.45, 4.6, 1.6, 2.55, 6.9, 'crate'));

    // Mid Double Doors (z = -12..-11.3) with central 2.2m sniper gap!
    blocks.push(box(-14, 0, -12, -7.5, 5.5, -11, 'sandstone'));
    blocks.push(box(7.5, 0, -12, 14, 5.5, -11, 'sandstone'));
    blocks.push(box(-7.5, 0, -11.9, -1.1, 3.8, -11.2, 'metal', { penFactor: 0.34 }));
    blocks.push(box(1.1, 0, -11.9, 7.5, 3.8, -11.2, 'metal', { penFactor: 0.34 }));
    blocks.push(box(-7.5, 3.8, -12, 7.5, 5.5, -11, 'sandstone'));

    // CT Mid Cover Box
    blocks.push(box(-6, 0, -24, -3.5, 1.4, -21.5, 'crate'));
    blocks.push(box(3.5, 0, -23, 6, 1.4, -20.5, 'crate'));

    // 4. Short A / Catwalk (East of Mid: x = 16..28, z = -22..4)
    // Stepped platform leading up to Site A height (y = 0.8)
    blocks.push(box(16, 0, -8, 22, 0.4, -4, 'sandstone', { isFloor: true }));
    blocks.push(box(16, 0, -16, 24, 0.8, -8, 'sandstone', { isFloor: true }));
    blocks.push(box(18, 0, -26, 24, 0.8, -16, 'sandstone', { isFloor: true }));
    // Partition wall between Short A and A Long
    blocks.push(box(24, 0, -22, 26, 5.5, 12, 'sandstone'));
    blocks.push(box(21.8, 0.8, -15, 24.0, 2.2, -12.5, 'crate')); // Short A boost box

    // 5. A Long Corridor & A Doors (East Side: x = 26..48, z = -18..34)
    // A Long entrance walls at z = 20 with wide 7m doorway (x = 29..36)
    blocks.push(box(16, 0, 20, 29, 6.0, 22, 'sandstone'));
    blocks.push(box(36, 0, 20, 48, 6.0, 22, 'sandstone'));
    blocks.push(box(29, 4.0, 20, 36, 6.0, 22, 'sandstone'));
    // A Long Blue/Wood Cover Crates
    blocks.push(box(38, 0, 6, 41.5, 1.6, 9.5, 'crate'));
    blocks.push(box(28.5, 0, -4, 31.5, 1.5, -1, 'crate'));
    blocks.push(box(41, 0, -12, 44.5, 1.7, -8.5, 'crate'));
    blocks.push(box(41.5, 1.7, -11.5, 44, 2.9, -9, 'crate'));

    // 6. Bombsite A (Northeast: x = 20..48, z = -48..-22)
    // Elevated Site A platform (y = 0.8) with easy wide ramp steps from A Long & CT Spawn
    blocks.push(box(24, 0, -44, 44, 0.8, -28, 'sandstone', { isFloor: true }));
    // Step ramp from A Long (south edge of platform)
    blocks.push(box(32, 0, -28, 42, 0.4, -26, 'sandstone', { isFloor: true }));
    // Step ramp from CT Spawn (west edge of platform)
    blocks.push(box(22, 0, -42, 24, 0.4, -32, 'sandstone', { isFloor: true }));
    // Bombsite A Decal Plate
    blocks.push(box(31, 0.805, -37, 35, 0.82, -33, 'bombsiteA', { stretchUV: true, isFloor: true }));
    // Site A Cover Crates (Triple & Ninja boxes)
    blocks.push(box(28, 0.8, -36, 30.2, 2.3, -33.8, 'crate'));
    blocks.push(box(28.2, 2.3, -35.8, 30.0, 3.6, -34.0, 'crate'));
    blocks.push(box(36.5, 0.8, -39.5, 39.2, 2.3, -36.8, 'crate'));
    blocks.push(box(39, 0.8, -32, 41.5, 2.2, -29.5, 'crate'));

    // CT-to-A Wall & Archway (x = 16..18, z = -48..-32) with wide CT entry (z = -42..-34)
    blocks.push(box(16, 0, -34, 18, 6.0, -28, 'sandstone'));
    blocks.push(box(16, 0, -48, 18, 6.0, -42, 'sandstone'));
    blocks.push(box(16, 4.0, -42, 18, 6.0, -34, 'sandstone'));

    // 7. B Tunnels (West / Southwest: x = -48..-16, z = -12..26)
    // Tunnels outer walls & covered roof
    blocks.push(box(-48, 0, 24, -36, 5.8, 26, 'tunnel')); // South B entry wall left
    blocks.push(box(-26, 0, 24, -16, 5.8, 26, 'tunnel')); // South B entry wall right
    blocks.push(box(-36, 3.8, 24, -26, 5.8, 26, 'tunnel')); // South entry lintel

    // East wall of B Tunnels separating from Mid (gap at z = 4..12 connects to Mid!)
    blocks.push(box(-22, 0, 12, -20, 5.8, 24, 'tunnel'));
    blocks.push(box(-22, 0, -12, -20, 5.8, 4, 'tunnel'));
    blocks.push(box(-22, 3.8, 4, -20, 5.8, 12, 'tunnel'));

    // Tunnel Exit Wall into Bombsite B (z = -14..-12) with wide 8m doorway (x = -38..-30)
    blocks.push(box(-48, 0, -14, -38, 6.0, -12, 'tunnel'));
    blocks.push(box(-30, 0, -14, -18, 6.0, -12, 'tunnel'));
    blocks.push(box(-38, 4.0, -14, -30, 6.0, -12, 'tunnel'));

    // Tunnel Ceiling Slab (gives awesome indoor/shadowed contrast!)
    blocks.push(box(-48, 4.8, -12, -22, 5.8, 24, 'tunnel'));
    // Interior Tunnel Pillar & Crates
    blocks.push(box(-35, 0, 6, -32.5, 4.8, 8.5, 'tunnel'));
    blocks.push(box(-44, 0, -2, -41.5, 1.5, 0.5, 'crate'));
    blocks.push(box(-27, 0, 16, -24.5, 1.4, 18.5, 'crate'));

    // 8. Bombsite B Courtyard (Northwest: x = -48..-16, z = -48..-14)
    // Bombsite B Decal Plate
    blocks.push(box(-36, 0.005, -34, -32, 0.02, -30, 'bombsiteB', { stretchUV: true, isFloor: true }));
    // B Site Pillar & Stack Crates
    blocks.push(box(-39.5, 0, -28, -37.2, 4.6, -25.7, 'sandstone'));
    blocks.push(box(-32, 0, -26, -29.5, 1.6, -23.5, 'crate'));
    blocks.push(box(-31.6, 1.6, -25.6, -29.8, 2.8, -23.8, 'crate'));
    blocks.push(box(-43, 0, -39, -39.5, 1.6, -36, 'crate'));
    blocks.push(box(-26, 0, -40, -23, 1.5, -37.5, 'crate'));
    // B Back Platform
    blocks.push(box(-46, 0, -46, -32, 0.7, -42, 'sandstone', { isFloor: true }));
    blocks.push(box(-32, 0, -46, -30, 0.35, -42, 'sandstone', { isFloor: true }));

    // B-to-CT Wall & Doors/Window (x = -18..-16, z = -48..-14)
    // Wide B Door entry at z = -34..-27 and B Window peek at z = -22..-17!
    blocks.push(box(-18, 0, -48, -16, 6.0, -34, 'sandstone'));
    blocks.push(box(-18, 0, -27, -16, 6.0, -22, 'sandstone'));
    blocks.push(box(-18, 0, -17, -16, 6.0, -12, 'sandstone'));
    blocks.push(box(-18, 3.8, -34, -16, 6.0, -27, 'sandstone')); // Door lintel
    blocks.push(box(-18, 0, -22, -16, 1.1, -17, 'sandstone'));   // Window sill
    blocks.push(box(-18, 3.5, -22, -16, 6.0, -17, 'sandstone')); // Window lintel
    // Semi-open B double door leaf
    blocks.push(box(-17.8, 0, -34, -17.2, 3.8, -31.2, 'metal', { penFactor: 0.34 }));

    // 9. CT Spawn Cover (North Center: x = -14..14, z = -48..-30)
    blocks.push(box(-7, 0, -38, -4.5, 1.5, -35.5, 'crate'));
    blocks.push(box(4.5, 0, -39, 7, 1.5, -36.5, 'crate'));

    // Zones & Spawns
    const spawns = {
      T: [
        { x: -6, y: 0, z: 40, yaw: 0 },
        { x: -2, y: 0, z: 41.5, yaw: 0 },
        { x: 2, y: 0, z: 41.5, yaw: 0 },
        { x: 6, y: 0, z: 40, yaw: 0 },
        { x: 0, y: 0, z: 38, yaw: 0 },
      ],
      CT: [
        { x: -6, y: 0, z: -42, yaw: Math.PI },
        { x: -2, y: 0, z: -43.5, yaw: Math.PI },
        { x: 2, y: 0, z: -43.5, yaw: Math.PI },
        { x: 6, y: 0, z: -42, yaw: Math.PI },
        { x: 0, y: 0, z: -40, yaw: Math.PI },
      ],
      DM: [
        { x: -6, y: 0, z: 40, yaw: 0 },
        { x: 6, y: 0, z: -42, yaw: Math.PI },
        { x: 35, y: 0.8, z: -31, yaw: -Math.PI * 0.7 },
        { x: -35, y: 0, z: -30, yaw: Math.PI * 0.6 },
        { x: 33, y: 0, z: 12, yaw: 0 },
        { x: -34, y: 0, z: 14, yaw: 0 },
        { x: 0, y: 0, z: -18, yaw: Math.PI },
        { x: 0, y: 0, z: 14, yaw: 0 },
        { x: 20, y: 0.8, z: -18, yaw: -Math.PI * 0.5 },
        { x: -24, y: 0, z: -22, yaw: Math.PI * 0.3 },
      ],
    };

    const bombsites = [
      {
        id: 'A',
        name: 'Bombsite A',
        center: { x: 33, y: 0.8, z: -35 },
        minX: 25, maxX: 43, minZ: -43, maxZ: -28,
      },
      {
        id: 'B',
        name: 'Bombsite B',
        center: { x: -34, y: 0, z: -32 },
        minX: -45, maxX: -22, minZ: -44, maxZ: -20,
      },
    ];

    // Tactical Waypoint Graph for AI Navigation
    const waypoints = {
      t_spawn:     { x: 0, y: 0, z: 38, neighbors: ['t_mid_entry', 't_b_outside', 't_a_outside'] },
      t_mid_entry: { x: 0, y: 0, z: 22, neighbors: ['t_spawn', 'mid_south', 't_b_outside', 't_a_outside'] },
      mid_south:   { x: -3, y: 0, z: 10, neighbors: ['t_mid_entry', 'mid_b_conn', 'mid_north', 'short_entry'] },
      mid_north:   { x: 0, y: 0, z: -6, neighbors: ['mid_south', 'mid_doors', 'short_entry'] },
      mid_doors:   { x: 0, y: 0, z: -15, neighbors: ['mid_north', 'ct_mid'] },
      ct_mid:      { x: 0, y: 0, z: -27, neighbors: ['mid_doors', 'ct_spawn', 'b_doors', 'a_ramp_entry'] },
      ct_spawn:    { x: 0, y: 0, z: -40, neighbors: ['ct_mid', 'b_doors', 'a_ramp_entry'] },

      // A Route
      t_a_outside: { x: 30, y: 0, z: 29, neighbors: ['t_spawn', 't_mid_entry', 'a_doors'] },
      a_doors:     { x: 32.5, y: 0, z: 19, neighbors: ['t_a_outside', 'a_long_mid'] },
      a_long_mid:  { x: 34, y: 0, z: 2, neighbors: ['a_doors', 'a_long_top'] },
      a_long_top:  { x: 36, y: 0, z: -18, neighbors: ['a_long_mid', 'site_a_ramp'] },
      short_entry: { x: 18, y: 0.4, z: -6, neighbors: ['mid_south', 'mid_north', 'short_top'] },
      short_top:   { x: 19.5, y: 0.8, z: -20, neighbors: ['short_entry', 'site_a_west'] },
      a_ramp_entry:{ x: 18, y: 0, z: -38, neighbors: ['ct_spawn', 'ct_mid', 'site_a_west'] },
      site_a_west: { x: 26, y: 0.8, z: -36, neighbors: ['a_ramp_entry', 'short_top', 'site_a'] },
      site_a_ramp: { x: 36, y: 0.4, z: -26, neighbors: ['a_long_top', 'site_a'] },
      site_a:      { x: 33, y: 0.8, z: -35, neighbors: ['site_a_west', 'site_a_ramp'] },

      // B Route
      t_b_outside: { x: -29, y: 0, z: 30, neighbors: ['t_spawn', 't_mid_entry', 'b_tunnels_s'] },
      b_tunnels_s: { x: -31, y: 0, z: 18, neighbors: ['t_b_outside', 'b_tunnels_m', 'mid_b_conn'] },
      mid_b_conn:  { x: -19, y: 0, z: 8, neighbors: ['mid_south', 'b_tunnels_s', 'b_tunnels_m'] },
      b_tunnels_m: { x: -34, y: 0, z: -2, neighbors: ['b_tunnels_s', 'mid_b_conn', 'b_tun_exit'] },
      b_tun_exit:  { x: -34, y: 0, z: -15, neighbors: ['b_tunnels_m', 'site_b'] },
      site_b:      { x: -34, y: 0, z: -32, neighbors: ['b_tun_exit', 'b_doors', 'b_back'] },
      b_back:      { x: -39, y: 0, z: -35, neighbors: ['site_b'] },
      b_doors:     { x: -17, y: 0, z: -29.2, neighbors: ['ct_mid', 'ct_spawn', 'site_b'] },
    };

    const callouts = [
      { label: 'T SPAWN', x: 0, z: 40 },
      { label: 'MID', x: 0, z: 4 },
      { label: 'MID DOORS', x: 0, z: -12 },
      { label: 'CT SPAWN', x: 0, z: -41 },
      { label: 'SHORT A', x: 20, z: -14 },
      { label: 'A LONG', x: 34, z: 2 },
      { label: 'SITE A', x: 33, z: -35 },
      { label: 'B TUNNELS', x: -34, z: 2 },
      { label: 'SITE B', x: -34, z: -32 },
    ];

    return {
      name: 'de_sandstorm',
      bounds: { minX: -48, maxX: 48, minZ: -48, maxZ: 48 },
      blocks,
      spawns,
      bombsites,
      waypoints,
      callouts,
    };
  }

  CSWeb.MapBuilder = {
    createSandstormMap,
  };
})(window);

// 6 Handcrafted Tilt Labyrinth Boards (normalized board space 1000 x 640)
// Ball radius is 18, so all corridors are >= 76 units wide for fair, crisp navigation.
// Themes alternate rich 3D handcrafted walnut/maple wood and sleek neon/cyber-slate boards.

export const BOARD_W = 1000;
export const BOARD_H = 640;
export const BALL_R = 18;

export const LEVELS = [
  {
    id: 1,
    name: '胡桃木入门',
    subtitle: 'Walnut Atelier',
    theme: 'wood',
    parTime: 18,
    start: { x: 92, y: 92 },
    goal: { x: 902, y: 548, r: 30 },
    // Walls: [x, y, w, h]
    walls: [
      [180, 0, 26, 440],
      [370, 200, 26, 440],
      [560, 0, 26, 440],
      [750, 200, 26, 440],
    ],
    // Pitfalls: { x, y, r }
    holes: [
      { x: 92, y: 310, r: 24 },
      { x: 288, y: 525, r: 24 },
      { x: 478, y: 120, r: 24 },
      { x: 668, y: 515, r: 24 },
    ],
    bumpers: [
      { x: 288, y: 270, r: 24, power: 540 },
      { x: 668, y: 280, r: 24, power: 540 },
    ],
    boosts: [
      { x: 430, y: 275, w: 96, h: 48, dx: 0, dy: -1, force: 680 },
    ],
    lasers: [],
    gates: [],
    stars: [
      { x: 92, y: 550 },
      { x: 478, y: 390 },
      { x: 878, y: 105 },
    ],
  },
  {
    id: 2,
    name: '黄铜弹珠台',
    subtitle: 'Brass Bumper Hall',
    theme: 'wood',
    parTime: 22,
    start: { x: 84, y: 320 },
    goal: { x: 912, y: 320, r: 30 },
    walls: [
      [190, 0, 24, 215],
      [190, 425, 24, 215],
      [410, 140, 24, 360],
      [600, 0, 24, 225],
      [600, 415, 24, 225],
      [785, 165, 24, 310],
    ],
    holes: [
      { x: 312, y: 125, r: 24 },
      { x: 312, y: 515, r: 24 },
      { x: 515, y: 320, r: 25 },
      { x: 702, y: 135, r: 24 },
      { x: 702, y: 505, r: 24 },
    ],
    bumpers: [
      { x: 312, y: 320, r: 28, power: 640 },
      { x: 515, y: 165, r: 24, power: 600 },
      { x: 515, y: 475, r: 24, power: 600 },
      { x: 702, y: 320, r: 28, power: 650 },
    ],
    boosts: [
      { x: 235, y: 34, w: 135, h: 44, dx: 1, dy: 0, force: 720 },
      { x: 642, y: 562, w: 125, h: 44, dx: 1, dy: 0, force: 720 },
    ],
    lasers: [],
    gates: [
      // Sliding brass gate across center opening
      { x: 600, y: 225, w: 24, h: 110, axis: 'y', amp: 42, speed: 1.7, phase: 0 },
    ],
    stars: [
      { x: 312, y: 54 },
      { x: 515, y: 566 },
      { x: 895, y: 95 },
    ],
  },
  {
    id: 3,
    name: '霓虹激光走廊',
    subtitle: 'Neon Laser Grid',
    theme: 'neon',
    parTime: 25,
    start: { x: 85, y: 545 },
    goal: { x: 912, y: 95, r: 30 },
    walls: [
      [0, 420, 770, 24],
      [230, 210, 770, 24],
    ],
    holes: [
      { x: 295, y: 535, r: 24 },
      { x: 565, y: 515, r: 24 },
      { x: 650, y: 315, r: 25 },
      { x: 350, y: 325, r: 25 },
      { x: 465, y: 108, r: 24 },
      { x: 735, y: 120, r: 24 },
    ],
    bumpers: [
      { x: 892, y: 525, r: 26, power: 580 },
      { x: 112, y: 318, r: 26, power: 580 },
    ],
    boosts: [
      { x: 380, y: 505, w: 130, h: 46, dx: 1, dy: 0, force: 760 },
      { x: 440, y: 296, w: 130, h: 46, dx: -1, dy: 0, force: 760 },
      { x: 240, y: 82, w: 140, h: 46, dx: 1, dy: 0, force: 780 },
    ],
    // Pulsing lasers: jump over with Micro-Hop or wait for off-cycle!
    lasers: [
      { x1: 430, y1: 444, x2: 430, y2: 640, period: 3.2, duty: 0.48, phase: 0 },
      { x1: 500, y1: 234, x2: 500, y2: 420, period: 3.0, duty: 0.48, phase: 1.5 },
      { x1: 605, y1: 0, x2: 605, y2: 210, period: 2.8, duty: 0.46, phase: 0.7 },
    ],
    gates: [],
    stars: [
      { x: 700, y: 555 },
      { x: 225, y: 325 },
      { x: 605, y: 105 },
    ],
  },
  {
    id: 4,
    name: '双桥跃坑试炼',
    subtitle: 'Twin Leap Bridges',
    theme: 'wood',
    parTime: 26,
    start: { x: 85, y: 95 },
    goal: { x: 912, y: 545, r: 30 },
    walls: [
      [185, 0, 24, 300],
      [185, 390, 24, 250],
      [390, 120, 24, 400],
      [595, 0, 24, 250],
      [595, 345, 24, 295],
      [795, 130, 24, 385],
    ],
    holes: [
      // Narrow trap line you can jump over cleanly with Space / Primary!
      { x: 95, y: 260, r: 25 },
      { x: 295, y: 205, r: 26 },
      { x: 295, y: 465, r: 26 },
      { x: 500, y: 175, r: 25 },
      { x: 500, y: 455, r: 25 },
      { x: 705, y: 215, r: 26 },
      { x: 705, y: 465, r: 26 },
      { x: 895, y: 310, r: 25 },
    ],
    bumpers: [
      { x: 295, y: 335, r: 24, power: 620 },
      { x: 500, y: 315, r: 26, power: 620 },
      { x: 705, y: 340, r: 24, power: 620 },
    ],
    boosts: [
      { x: 70, y: 440, w: 48, h: 120, dx: 0, dy: 1, force: 740 },
      { x: 476, y: 40, w: 96, h: 46, dx: 1, dy: 0, force: 760 },
    ],
    lasers: [],
    gates: [
      { x: 390, y: 14, w: 24, h: 86, axis: 'y', amp: 24, speed: 2.0, phase: 0 },
      { x: 795, y: 530, w: 24, h: 86, axis: 'y', amp: 24, speed: 2.2, phase: 1.5 },
    ],
    stars: [
      { x: 95, y: 568 },
      { x: 500, y: 62 },
      { x: 905, y: 80 },
    ],
  },
  {
    id: 5,
    name: '赛博涡旋矩阵',
    subtitle: 'Cyber Spiral Vault',
    theme: 'neon',
    parTime: 30,
    start: { x: 82, y: 82 },
    goal: { x: 500, y: 320, r: 30 },
    walls: [
      // Outer spiral ring
      [165, 120, 670, 22],
      [813, 120, 22, 400],
      [165, 498, 670, 22],
      [165, 235, 22, 285],
      // Inner spiral ring
      [300, 235, 390, 22],
      [668, 235, 22, 170],
      [300, 383, 390, 22],
    ],
    holes: [
      { x: 350, y: 60, r: 22 },
      { x: 660, y: 60, r: 22 },
      { x: 916, y: 240, r: 24 },
      { x: 916, y: 440, r: 24 },
      { x: 650, y: 580, r: 22 },
      { x: 330, y: 580, r: 22 },
      { x: 84, y: 390, r: 24 },
      { x: 460, y: 185, r: 22 },
      { x: 745, y: 345, r: 22 },
      { x: 480, y: 445, r: 22 },
    ],
    bumpers: [
      { x: 916, y: 84, r: 24, power: 580 },
      { x: 916, y: 556, r: 24, power: 580 },
      { x: 84, y: 556, r: 24, power: 580 },
      { x: 240, y: 320, r: 22, power: 560 },
    ],
    boosts: [
      { x: 445, y: 38, w: 120, h: 42, dx: 1, dy: 0, force: 820 },
      { x: 445, y: 558, w: 120, h: 42, dx: -1, dy: 0, force: 820 },
      { x: 525, y: 168, w: 120, h: 40, dx: 1, dy: 0, force: 780 },
    ],
    lasers: [
      { x1: 835, y1: 320, x2: 1000, y2: 320, period: 2.8, duty: 0.45, phase: 0 },
      { x1: 0, y1: 280, x2: 165, y2: 280, period: 2.8, duty: 0.45, phase: 1.4 },
      { x1: 375, y1: 257, x2: 375, y2: 383, period: 2.6, duty: 0.44, phase: 0.5 },
    ],
    gates: [
      { x: 740, y: 235, w: 22, h: 80, axis: 'y', amp: 32, speed: 2.1, phase: 0 },
    ],
    stars: [
      { x: 916, y: 345 },
      { x: 84, y: 200 },
      { x: 612, y: 320 },
    ],
  },
  {
    id: 6,
    name: '终极霓虹圣殿',
    subtitle: 'Apex Neon Gauntlet',
    theme: 'neon',
    parTime: 34,
    start: { x: 80, y: 558 },
    goal: { x: 918, y: 82, r: 30 },
    walls: [
      [175, 130, 22, 510],
      [350, 0, 22, 490],
      [525, 145, 22, 495],
      [700, 0, 22, 490],
      [840, 200, 22, 440],
    ],
    holes: [
      { x: 88, y: 390, r: 24 },
      { x: 88, y: 220, r: 24 },
      { x: 268, y: 195, r: 25 },
      { x: 268, y: 410, r: 25 },
      { x: 444, y: 530, r: 25 },
      { x: 444, y: 295, r: 25 },
      { x: 620, y: 165, r: 25 },
      { x: 620, y: 410, r: 25 },
      { x: 778, y: 515, r: 24 },
      { x: 778, y: 270, r: 24 },
      { x: 925, y: 375, r: 24 },
    ],
    bumpers: [
      { x: 268, y: 305, r: 24, power: 680 },
      { x: 444, y: 415, r: 24, power: 680 },
      { x: 620, y: 295, r: 24, power: 680 },
      { x: 925, y: 535, r: 25, power: 660 },
    ],
    boosts: [
      { x: 64, y: 268, w: 46, h: 90, dx: 0, dy: -1, force: 820 },
      { x: 422, y: 145, w: 46, h: 110, dx: 0, dy: -1, force: 820 },
      { x: 756, y: 325, w: 46, h: 110, dx: 0, dy: -1, force: 840 },
    ],
    lasers: [
      { x1: 197, y1: 525, x2: 350, y2: 525, period: 2.6, duty: 0.46, phase: 0 },
      { x1: 372, y1: 190, x2: 525, y2: 190, period: 2.5, duty: 0.46, phase: 1.2 },
      { x1: 547, y1: 525, x2: 700, y2: 525, period: 2.4, duty: 0.46, phase: 0.4 },
      { x1: 722, y1: 155, x2: 862, y2: 155, period: 2.3, duty: 0.45, phase: 1.5 },
    ],
    gates: [
      { x: 175, y: 22, w: 22, h: 78, axis: 'y', amp: 24, speed: 2.3, phase: 0 },
      { x: 525, y: 24, w: 22, h: 86, axis: 'y', amp: 26, speed: 2.4, phase: 1.0 },
      { x: 840, y: 20, w: 22, h: 92, axis: 'y', amp: 38, speed: 2.5, phase: 2.0 },
    ],
    stars: [
      { x: 88, y: 66 },
      { x: 444, y: 66 },
      { x: 925, y: 458 },
    ],
  },
];

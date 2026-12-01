import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_STAGING_DESIGN_AXES,
  FURNISHING_SPATIAL_GROUNDING_DEFAULTS,
  compileRoomRenderPrompt,
  evaluateStagingDirectionsDiversity,
  planFurnishingsAutoPopulate,
  projectRoomWallElevations,
  type SceneNodeLike,
  type StagingDirectionCandidate,
} from '../furnishings'

function buildCompactStudyScene(opts?: {
  withWestWindow?: boolean
  reverseNorthWall?: boolean
}): Record<string, SceneNodeLike> {
  const reverseNorth = opts?.reverseNorthWall === true
  const nodes: Record<string, SceneNodeLike> = {
    lvl_1: { id: 'lvl_1', type: 'level', name: 'Ground Floor', level: 0, elevation: 0 },
    // 3.6m (East-West X) x 4.4m (North-South Z) compact study -> narrowDim = 3.4m <= 4.0m tight room
    w_north: {
      id: 'w_north',
      type: 'wall',
      parentId: 'lvl_1',
      start: reverseNorth ? [3.6, 0] : [0, 0],
      end: reverseNorth ? [0, 0] : [3.6, 0],
      height: 2.75,
      thickness: 0.16,
    },
    w_east: {
      id: 'w_east',
      type: 'wall',
      parentId: 'lvl_1',
      start: [3.6, 0],
      end: [3.6, 4.4],
      height: 2.75,
      thickness: 0.16,
    },
    w_south: {
      id: 'w_south',
      type: 'wall',
      parentId: 'lvl_1',
      start: [3.6, 4.4],
      end: [0, 4.4],
      height: 2.75,
      thickness: 0.16,
    },
    w_west: {
      id: 'w_west',
      type: 'wall',
      parentId: 'lvl_1',
      start: [0, 0],
      end: [0, 4.4],
      height: 2.75,
      thickness: 0.16,
    },
    d_south: {
      id: 'd_south',
      type: 'door',
      parentId: 'w_south',
      wallId: 'w_south',
      position: [1.8, 1.05, 0],
      width: 0.9,
      height: 2.1,
    },
    z_study: {
      id: 'z_study',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Compact Study',
      polygon: [
        [0.08, 0.08],
        [3.52, 0.08],
        [3.52, 4.32],
        [0.08, 4.32],
      ],
    },
  }

  if (opts?.withWestWindow) {
    nodes.win_west = {
      id: 'win_west',
      type: 'window',
      parentId: 'w_west',
      wallId: 'w_west',
      position: [2.2, 1.5, 0],
      width: 1.2,
      height: 1.35,
    }
  }

  return nodes
}

describe('Spatial Grounding, Right-Handed Wall Elevations & 4-of-7 Staging Diversity', () => {
  test('exports frozen defaults and 7 canonical structural staging axes', () => {
    expect(Object.isFrozen(FURNISHING_SPATIAL_GROUNDING_DEFAULTS)).toBe(true)
    expect(FURNISHING_SPATIAL_GROUNDING_DEFAULTS).toEqual({
      minWallRunM: 0.05,
      wallProximityTolM: 0.12,
      tightRoomThresholdM: 4.0,
    })
    expect(Object.isFrozen(DEFAULT_STAGING_DESIGN_AXES)).toBe(true)
    expect(DEFAULT_STAGING_DESIGN_AXES).toEqual([
      'plan',
      'ceiling',
      'floor',
      'seating',
      'storage',
      'lighting',
      'programme',
    ])
  })

  test('right-handed interior wall elevation chirality aligns interiorLeftOffsetM with compileRoomRenderPrompt LEFT vs RIGHT across wall orientations', () => {
    // Place two items along West wall w_west ([0, 0] -> [0, 4.4]):
    // Standing inside room at [2.4, 2.2] facing West [0, 2.2]:
    // - South wall (z=4.4) is on viewer's LEFT; North wall (z=0) is on viewer's RIGHT.
    // - Therefore an armchair near z=0.6..1.42 (North end) MUST sit on the RIGHT half of w_west's interior elevation
    //   (interiorLeftOffsetM = 4.4 - 1.42 = 2.98m), while a console near z=3.2..4.0 (South end) sits on the LEFT half (0.40m)!
    // Also place a nightstand near West end of North wall w_north (x=0.3..0.86) and test reversed w_north direction invariance.
    const baseScene = buildCompactStudyScene({ withWestWindow: true })
    const staged: Record<string, SceneNodeLike> = {
      ...baseScene,
      chair_north_end_of_west: {
        id: 'chair_north_end_of_west',
        type: 'furnishings:item',
        itemKind: 'armchair-accent',
        name: 'North-Corner Reading Chair',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        // Flush near inner face of w_west (halfThick=0.08, depthM=0.84 -> x = 0.08 + 0.42 + 0.02 = 0.52), yaw = +pi/2 facing East
        position: [0.52, 0, 1.01],
        rotation: Math.PI / 2,
        widthM: 0.82,
        depthM: 0.84,
        heightM: 0.84,
      },
      console_south_end_of_west: {
        id: 'console_south_end_of_west',
        type: 'furnishings:item',
        itemKind: 'console-table',
        name: 'South-Side Slim Console',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        position: [0.28, 0, 3.6],
        rotation: Math.PI / 2,
        widthM: 0.8,
        depthM: 0.36,
        heightM: 0.8,
      },
      nightstand_west_of_north: {
        id: 'nightstand_west_of_north',
        type: 'furnishings:item',
        itemKind: 'nightstand',
        name: 'West-Side Pedestal',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        // Near West end of North wall (x = 0.30..0.86 -> xCenter = 0.58)
        position: [0.58, 0, 0.32],
        rotation: 0,
        widthM: 0.56,
        depthM: 0.44,
        heightM: 0.58,
      },
    }

    const elev = projectRoomWallElevations(staged, 'Compact Study')
    const westWall = elev.walls.find((w) => w.wallId === 'w_west')!
    expect(westWall).toBeDefined()
    // w_west sits at x=0; room interior is +X (East), so inwardPlan = [+1, 0]
    expect(westWall.inwardPlanX).toBeCloseTo(1, 5)
    expect(westWall.inwardPlanY).toBeCloseTo(0, 5)

    const chairProj = elev.attributions.find((a) => a.nodeId === 'chair_north_end_of_west')!
    const consoleProj = elev.attributions.find((a) => a.nodeId === 'console_south_end_of_west')!
    expect(chairProj.wallId).toBe('w_west')
    expect(consoleProj.wallId).toBe('w_west')
    expect(consoleProj.interiorLeftOffsetM).toBeCloseTo(0.4, 5)
    expect(chairProj.interiorLeftOffsetM).toBeCloseTo(2.98, 5)
    expect(consoleProj.interiorLeftOffsetM).toBeLessThan(chairProj.interiorLeftOffsetM)
    expect(chairProj.interiorRightOffsetM).toBe(
      Number((chairProj.interiorLeftOffsetM + chairProj.runM).toFixed(6)),
    )

    // Verify camera prompt facing West wall square-on agrees: w_south is LEFT and w_north is RIGHT!
    const westCam = compileRoomRenderPrompt(staged, 'z_study', {
      id: 'west-elev',
      fromXz: [2.4, 2.2],
      lookAtXz: [0.0, 2.2],
      camera: '35mm square-on to west window wall',
    })
    expect(westCam.sides.AHEAD).toContain('w_west')
    expect(westCam.sides.LEFT).toContain('w_south')
    expect(westCam.sides.RIGHT).toContain('w_north')
    expect(westCam.sides.BEHIND).toContain('w_east')

    // Verify North wall elevation chirality is invariant under reversing w_north's start/end endpoints!
    const northPedestal = elev.attributions.find((a) => a.nodeId === 'nightstand_west_of_north')!
    expect(northPedestal.wallId).toBe('w_north')
    expect(northPedestal.interiorLeftOffsetM).toBeCloseTo(0.3, 5)

    const reversedScene: Record<string, SceneNodeLike> = {
      ...buildCompactStudyScene({ withWestWindow: true, reverseNorthWall: true }),
      nightstand_west_of_north: staged.nightstand_west_of_north!,
    }
    const reversedElev = projectRoomWallElevations(reversedScene, 'compact study')
    const revPedestal = reversedElev.attributions.find((a) => a.nodeId === 'nightstand_west_of_north')!
    expect(revPedestal.wallId).toBe('w_north')
    // Facing North wall from inside room: West is STILL on the viewer's LEFT (0.30m), even when w_north is drawn East->West!
    expect(revPedestal.interiorLeftOffsetM).toBeCloseTo(0.3, 5)

    const northCam = compileRoomRenderPrompt(reversedScene, 'Compact Study', {
      id: 'north-elev',
      fromXz: [1.8, 2.6],
      lookAtXz: [1.8, 0.0],
    })
    expect(northCam.sides.AHEAD).toContain('w_north')
    expect(northCam.sides.LEFT).toContain('w_west')
    expect(northCam.sides.RIGHT).toContain('w_east')
  })

  test('clips 45-degree rotated table OBB to near-wall band, rejects grazing corners (< 0.05m), and breaks corner ties by (round6(centerPerpM), -round6(runM))', () => {
    const baseScene = buildCompactStudyScene()
    // w_north has centerline z = 0, thickness = 0.16 -> inner wall face at z = 0.08, near-wall band extends to z = 0.08 + 0.12 = 0.20m.
    // 1. 45° rotated 1.2m x 1.2m square table (half-diagonal = 0.6 * sqrt(2) = 0.848528m):
    //    Place North corner flush at inner wall face z = 0.08 -> centerZ = 0.08 + 0.848528 = 0.928528m.
    //    Only the 45° wedge in z in [0.08, 0.20] (height 0.12m) enters the near-wall band -> width = 2 * 0.12 = 0.24m (<< 1.697m full diagonal!).
    // 2. Grazing 45° side table (0.6m x 0.6m, half-diag = 0.424264m) whose North corner sits at z = 0.185m (0.105m from wall face):
    //    Enters z <= 0.20m by only 0.015m -> clipped width = 2 * 0.015 = 0.03m < 0.05m minWallRunM -> REJECTED!
    // 3. Corner bookcase tie-breaker in NE corner (w_north z=0.08 face vs w_east x=3.52 face):
    //    Case A: Rectangular bookcase (width 0.94m along w_north, depth 0.34m along w_east) flush in NE corner:
    //            centerPerpM to w_north = 0.19m < centerPerpM to w_east = 0.49m -> w_north wins by smaller centerPerpM!
    //    Case B: L-equal-center corner unit where centerPerpM is equal (0.25m to w_north and 0.25m to w_east),
    //            Wait: if an item is rotated or positioned so centerPerpM is identical on both walls while clipped runM
    //            is longer on w_east (e.g. w_east clipped run is clipped less than w_north due to wall endpoint), longer runM wins!
    const halfDiagTable = 0.6 * Math.SQRT2
    const halfDiagGrazing = 0.3 * Math.SQRT2

    const scene: Record<string, SceneNodeLike> = {
      ...baseScene,
      table_rot45: {
        id: 'table_rot45',
        type: 'furnishings:item',
        itemKind: 'dining-table-round',
        name: 'Rotated 45deg Square Table',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        position: [1.8, 0, 0.08 + halfDiagTable],
        rotation: Math.PI / 4,
        widthM: 1.2,
        depthM: 1.2,
        heightM: 0.76,
      },
      table_grazing: {
        id: 'table_grazing',
        type: 'furnishings:item',
        itemKind: 'side-end-table',
        name: 'Grazing Corner Table',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        position: [1.1, 0, 0.185 + halfDiagGrazing],
        rotation: Math.PI / 4,
        widthM: 0.6,
        depthM: 0.6,
        heightM: 0.56,
      },
      bookcase_corner: {
        id: 'bookcase_corner',
        type: 'furnishings:item',
        itemKind: 'bookshelf-tall',
        name: 'NE Corner Bookcase',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        // xCenter = 3.52 - 0.02 - 0.47 = 3.03 (centerPerp to w_east = 0.49m)
        // zCenter = 0.08 + 0.02 + 0.17 = 0.27 (centerPerp to w_north = 0.19m)
        position: [3.03, 0, 0.27],
        rotation: 0,
        widthM: 0.94,
        depthM: 0.34,
        heightM: 1.92,
      },
      equal_perp_tie_unit: {
        id: 'equal_perp_tie_unit',
        type: 'furnishings:item',
        itemKind: 'ottoman',
        name: 'NW Corner Equal-Perp Unit',
        parentId: 'lvl_1',
        roomName: 'Compact Study',
        // Square 0.60m x 0.60m placed at xCenter = 0.08 + 0.22 = 0.30 (centerPerp to w_west = 0.22m, overhanging x < 0 by 0.08m!)
        // and zCenter = 0.08 + 0.22 = 0.30 (centerPerp to w_north = 0.22m), shifted in X vs Z?
        // Even cleaner: keep xCenter = 0.38 (centerPerp to w_west = 0.30m) and zCenter = 0.38 (centerPerp to w_north = 0.30m)
        // on a 0.64m x 0.64m square, EXCEPT w_north starts at x = 0.20 so w_north clips 0.14m off its run!
        position: [0.38, 0, 0.38],
        rotation: 0,
        widthM: 0.64,
        depthM: 0.64,
        heightM: 0.45,
      },
    }

    // Shorten w_north start slightly to [0.20, 0] so equal_perp_tie_unit has identical centerPerpM (0.30m) to w_north and w_west,
    // while w_west gets full 0.64m runM vs w_north's clipped 0.50m runM ([0.20..0.70])!
    scene.w_north = {
      ...scene.w_north!,
      start: [0.2, 0],
      end: [3.6, 0],
    }

    const res = projectRoomWallElevations(scene, 'Compact Study')

    // 1. 45° table is clipped to ~0.24m corner wedge, NOT 1.697m full diagonal
    const rotProj = res.attributions.find((a) => a.nodeId === 'table_rot45')!
    expect(rotProj).toBeDefined()
    expect(rotProj.wallId).toBe('w_north')
    expect(rotProj.runM).toBeCloseTo(0.24, 4)
    expect(rotProj.runM).toBeLessThan(0.35)

    // 2. Grazing corner (< 0.05m) is rejected into unattributedNodeIds
    expect(res.attributions.some((a) => a.nodeId === 'table_grazing')).toBe(false)
    expect(res.unattributedNodeIds).toContain('table_grazing')

    // 3a. Rectangular bookcase breaks corner tie by smaller round6(centerPerpM) -> w_north
    const bcProj = res.attributions.find((a) => a.nodeId === 'bookcase_corner')!
    expect(bcProj.wallId).toBe('w_north')
    expect(bcProj.centerPerpM).toBeCloseTo(0.19, 5)
    expect(bcProj.runM).toBeCloseTo(0.94, 5)

    // 3b. Equal centerPerpM (0.30m on both w_north and w_west) breaks tie by larger runM (-round6(runM)) -> w_west (0.64m > 0.50m)
    const tieProj = res.attributions.find((a) => a.nodeId === 'equal_perp_tie_unit')!
    expect(tieProj.centerPerpM).toBeCloseTo(0.3, 5)
    expect(tieProj.wallId).toBe('w_west')
    expect(tieProj.runM).toBeCloseTo(0.64, 5)
  })

  test('computes true interior normals on non-convex chimney-breast rooms and validates bad inputs', () => {
    // Victorian study with projecting chimney breast along North wall (z = 0..0.45 for x = 1.1..2.5)
    const scene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: '1F', level: 0, elevation: 0 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [3.6, 4.0], end: [0, 4.0], height: 2.7, thickness: 0.14 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 4.0], end: [0, 0], height: 2.7, thickness: 0.14 },
      w_nl: { id: 'w_nl', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [1.1, 0], height: 2.7, thickness: 0.14 },
      w_ret_l: { id: 'w_ret_l', type: 'wall', parentId: 'lvl_1', start: [1.1, 0], end: [1.1, 0.45], height: 2.7, thickness: 0.14 },
      w_face: { id: 'w_face', type: 'wall', parentId: 'lvl_1', start: [1.1, 0.45], end: [2.5, 0.45], height: 2.7, thickness: 0.14 },
      w_ret_r: { id: 'w_ret_r', type: 'wall', parentId: 'lvl_1', start: [2.5, 0.45], end: [2.5, 0], height: 2.7, thickness: 0.14 },
      w_nr: { id: 'w_nr', type: 'wall', parentId: 'lvl_1', start: [2.5, 0], end: [3.6, 0], height: 2.7, thickness: 0.14 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [3.6, 0], end: [3.6, 4.0], height: 2.7, thickness: 0.14 },
      z_vic: {
        id: 'z_vic',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Victorian Study',
        polygon: [
          [0.07, 0.07],
          [1.03, 0.07],
          [1.03, 0.52],
          [2.57, 0.52],
          [2.57, 0.07],
          [3.53, 0.07],
          [3.53, 3.93],
          [0.07, 3.93],
        ],
      },
    }

    const res = projectRoomWallElevations(scene, 'Victorian Study')
    const leftReturn = res.walls.find((w) => w.wallId === 'w_ret_l')!
    const rightReturn = res.walls.find((w) => w.wallId === 'w_ret_r')!
    // Left return at x=1.1 borders left alcove (x < 1.1), NOT the solid chimney breast (x in 1.1..2.5 where centroid x=1.8 sits!)
    expect(leftReturn.inwardPlanX).toBeCloseTo(-1, 5)
    expect(rightReturn.inwardPlanX).toBeCloseTo(1, 5)

    expect(() => projectRoomWallElevations(scene, 'Nonexistent Room')).toThrow(/not found/i)
    expect(() => projectRoomWallElevations(scene, '   ')).toThrow()
    expect(() =>
      projectRoomWallElevations(scene, 'Victorian Study', { minWallRunM: Number.NaN }),
    ).toThrow()
    expect(() =>
      projectRoomWallElevations(scene, 'Victorian Study', { wallProximityTolM: -0.1 }),
    ).toThrow()
  })

  test('compileRoomRenderPrompt handles windowless vs windowed rooms, tight-room scale lock, diagonal front-plane clipping, mustAppear, and sceneConflicts', () => {
    // 1. Windowless room -> solidWallIds contains all 3 non-door walls, visibleWindowWalls is empty, scene claiming sunlight/windows triggers conflict
    const windowless = buildCompactStudyScene({ withWestWindow: false })
    windowless.desk_hero = {
      id: 'desk_hero',
      type: 'furnishings:item',
      itemKind: 'executive-desk',
      name: 'Heirloom Walnut Desk',
      parentId: 'lvl_1',
      roomName: 'Compact Study',
      position: [1.8, 0, 1.4],
      rotation: 0,
      widthM: 1.75,
      depthM: 0.82,
      heightM: 0.76,
    }

    const noWinPrompt = compileRoomRenderPrompt(
      windowless,
      'Compact Study',
      {
        id: 'hero-north',
        fromXz: [1.8, 3.8],
        lookAtXz: [1.8, 0.4],
        camera: '28mm eye-level from doorway',
        scene: 'Morning sunlight streams through the bright sash window onto the desk.',
      },
      {
        mustAppear: ['Framed brass Astrolabe'],
      },
    )

    expect(noWinPrompt.isTightRoom).toBe(true)
    expect(noWinPrompt.scaleBlock).toContain('TIGHT ROOM')
    expect(noWinPrompt.scaleBlock).toContain('<= 4.00m')
    expect(noWinPrompt.visibleWindowWalls).toEqual([])
    expect(noWinPrompt.solidWallIds).toEqual(expect.arrayContaining(['w_north', 'w_east', 'w_west']))
    expect(noWinPrompt.solidWallIds).not.toContain('w_south')
    expect(noWinPrompt.mustAppearBlock).toContain('Framed brass Astrolabe')
    expect(noWinPrompt.mustAppearBlock).toContain('Heirloom Walnut Desk')
    expect(noWinPrompt.orientationBlock).toContain('No windows are visible')
    expect(noWinPrompt.sceneConflicts.length).toBeGreaterThanOrEqual(1)

    // Negated prose ("no windows in frame") on a windowless view produces 0 sceneConflicts
    const cleanWindowless = compileRoomRenderPrompt(windowless, 'Compact Study', {
      id: 'hero-clean',
      fromXz: [1.8, 3.8],
      lookAtXz: [1.8, 0.4],
      scene: 'Warm tungsten lamp glow in a cosy study with no windows in frame.',
    })
    expect(cleanWindowless.sceneConflicts).toEqual([])

    // 2. Windowed room: facing West shows w_west in visibleWindowWalls; claiming "no windows" triggers conflict;
    //    facing East puts w_west in BEHIND so visibleWindowWalls is empty!
    const windowed = buildCompactStudyScene({ withWestWindow: true })
    const facingWindow = compileRoomRenderPrompt(windowed, 'Compact Study', {
      id: 'toward-west',
      fromXz: [2.8, 2.2],
      lookAtXz: [0.2, 2.2],
      scene: 'A dark windowless wall stands ahead of the desk.',
    })
    expect(facingWindow.visibleWindowWalls).toEqual(['w_west'])
    expect(facingWindow.sceneConflicts.length).toBe(1)
    expect(facingWindow.sceneConflicts[0]).toContain('w_west')

    const awayFromWindow = compileRoomRenderPrompt(windowed, 'Compact Study', {
      id: 'toward-east',
      fromXz: [1.2, 2.2],
      lookAtXz: [3.4, 2.2],
      scene: 'Streaming afternoon sunlight illuminates the east bookcase and window on the east wall.',
    })
    expect(awayFromWindow.sides.BEHIND).toContain('w_west')
    expect(awayFromWindow.visibleWindowWalls).toEqual([])
    // Flags both invisible window daylight AND opening claimed on solid east wall!
    expect(awayFromWindow.sceneConflicts.length).toBe(2)

    // 3. Diagonal wall crossing the camera front plane f = 0 (midpoint behind camera, far endpoint ahead of camera)
    const angledScene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: '1F', level: 0, elevation: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [5, 0], height: 2.8, thickness: 0.16 },
      // Angled SE wall from [5, 0] (North-East, ahead of camera) to [6.5, 6] (South-East, far behind camera at z=2.0)
      w_diag: { id: 'w_diag', type: 'wall', parentId: 'lvl_1', start: [6.5, 6], end: [5, 0], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [0, 6], end: [6.5, 6], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 6], end: [0, 0], height: 2.8, thickness: 0.16 },
      z_ang: {
        id: 'z_ang',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Angled Gallery',
        polygon: [
          [0.1, 0.1],
          [4.9, 0.1],
          [6.35, 5.9],
          [0.1, 5.9],
        ],
      },
    }
    // Camera at [2.5, 2.0] looking North [2.5, 0.2]: unclipped midpoint of w_diag is [5.75, 3.0] (behind camera z=2.0 -> f = -1.0 < 0!),
    // but front-plane clipping retains [5.5, 2.0] -> [5.0, 0.0] ahead and to the RIGHT of the camera!
    const diagPrompt = compileRoomRenderPrompt(angledScene, 'Angled Gallery', {
      id: 'gallery-north',
      fromXz: [2.5, 2.0],
      lookAtXz: [2.5, 0.2],
    })
    expect(diagPrompt.isTightRoom).toBe(false)
    expect(diagPrompt.sides.RIGHT).toContain('w_diag')
    expect(diagPrompt.sides.BEHIND).not.toContain('w_diag')

    // Validation errors on empty id or identical fromXz/lookAtXz
    expect(() =>
      compileRoomRenderPrompt(windowed, 'Compact Study', {
        id: '',
        fromXz: [1, 1],
        lookAtXz: [2, 2],
      }),
    ).toThrow()
    expect(() =>
      compileRoomRenderPrompt(windowed, 'Compact Study', {
        id: 'same-pt',
        fromXz: [2, 2],
        lookAtXz: [2, 2],
      }),
    ).toThrow()
  })

  test('evaluateStagingDirectionsDiversity enforces 4-of-7 pass, Jaccard colourway duplicate rejection, missing axis handling, and requiredBudgetTiers', () => {
    const dirA: StagingDirectionCandidate = {
      id: 'dir-01-value',
      name: 'Scandinavian Honest Timber',
      budgetTier: 'value',
      axes: {
        plan: 'Corner standing desk along north wall preserving open center floor',
        ceiling: 'Matte white acoustic plaster ceiling with flush linen drum luminaire',
        floor: 'Natural white-ash wide planks with flatweave warm-linen wool rug',
        seating: 'Ergonomic mesh task chair paired with compact bouclé reading chair',
        storage: 'Two freestanding open oak bookshelves flanking the window wall',
        lighting: 'Plug-in articulated brass task lamp and warm corner floor lamp',
        programme: 'Single-person focused remote engineering workspace and reading study',
      },
    }

    const dirB: StagingDirectionCandidate = {
      id: 'dir-02-designer',
      name: 'Architectural Walnut Salon',
      budgetTier: 'designer',
      axes: {
        plan: 'Floating center executive desk facing doorway with credenza backdrop',
        ceiling: 'Dropped walnut slat acoustic baffle cloud with recessed perimeter cove',
        floor: 'Herringbone smoked oak parquet with oversized hand-knotted silk rug',
        seating: 'Sculpted cognac leather lounge armchair, ottoman, and swivel desk chair',
        storage: 'Low fluted walnut credenza plus tall closed armoire cabinet',
        lighting: 'Hardwired architectural track spotlights and paired wall sconces',
        programme: 'Dual-purpose executive studio and two-client consultation lounge',
      },
    }

    const passRes = evaluateStagingDirectionsDiversity([dirA, dirB], {
      requiredBudgetTiers: ['value', 'designer'],
    })
    expect(passRes.valid).toBe(true)
    expect(passRes.minDifferingAxes).toBe(4)
    expect(passRes.candidateCount).toBe(2)
    expect(passRes.pairResults[0]?.diffCount).toBe(7)
    expect(passRes.nearDuplicates).toEqual([])
    expect(passRes.missingAxes).toEqual([])
    expect(passRes.missingBudgetTiers).toEqual([])

    // Reworded colourway clone (5 axes lexically >= 0.72 Jaccard, differs on only 2 axes) + missing 'designer' tier
    const dirAColourwayClone: StagingDirectionCandidate = {
      id: 'dir-03-clone',
      name: 'Scandinavian Timber in Sage',
      budgetTier: 'mid-tier',
      axes: {
        plan: 'Standing desk in north wall corner preserving open center floor',
        ceiling: 'Acoustic matte white plaster ceiling with linen flush drum luminaire',
        floor: 'Wide natural white-ash planks with warm-linen flatweave wool rug',
        seating: 'Compact bouclé reading chair paired with ergonomic mesh task chair',
        storage: 'Two open freestanding oak bookshelves flanking the window wall',
        lighting: 'Suspended linear LED pendant bar wired above desk',
        programme: 'Podcast recording studio and editing bay',
      },
    }

    const cloneRes = evaluateStagingDirectionsDiversity([dirA, dirAColourwayClone], {
      requiredBudgetTiers: ['value', 'designer'],
    })
    expect(cloneRes.valid).toBe(false)
    expect(cloneRes.nearDuplicates.length).toBe(1)
    expect(cloneRes.nearDuplicates[0]?.diffCount).toBe(2)
    expect(cloneRes.missingBudgetTiers).toEqual(['designer'])

    // Blank/missing axes are reported in missingAxes and NEVER counted as differing!
    const incompleteCandidate: StagingDirectionCandidate = {
      id: 'dir-04-incomplete',
      budgetTier: 'designer',
      axes: {
        plan: 'Built-in window bench workstation',
        ceiling: '   ',
      },
    }
    const missingRes = evaluateStagingDirectionsDiversity([dirA, incompleteCandidate], {
      axes: ['plan', 'ceiling', 'plan', 'storage', 'lighting'],
    })
    // Deduplicated axes -> 4 axes ('plan', 'ceiling', 'storage', 'lighting'), minDifferingAxes = 2
    expect(missingRes.axes).toEqual(['plan', 'ceiling', 'storage', 'lighting'])
    expect(missingRes.minDifferingAxes).toBe(2)
    expect(missingRes.valid).toBe(false)
    expect(missingRes.missingAxes).toEqual([
      { id: 'dir-04-incomplete', axis: 'ceiling' },
      { id: 'dir-04-incomplete', axis: 'storage' },
      { id: 'dir-04-incomplete', axis: 'lighting' },
    ])
    // Only 'plan' was populated on both, so diffCount is 1 (< 2), NOT 4!
    expect(missingRes.pairResults[0]?.diffCount).toBe(1)

    expect(() => evaluateStagingDirectionsDiversity([dirA], { minDifferingAxes: 0 })).toThrow()
    expect(() => evaluateStagingDirectionsDiversity([dirA, { ...dirB, id: 'dir-01-value' }])).toThrow(
      /duplicate/i,
    )
  })

  test('integrates cleanly with planFurnishingsAutoPopulate on a multi-room house scene', () => {
    const house: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Ground Floor', level: 0, elevation: 0 },
      w_south: { id: 'w_south', type: 'wall', parentId: 'level_1', start: [0, 6], end: [12, 6], height: 2.8, thickness: 0.16 },
      w_north: { id: 'w_north', type: 'wall', parentId: 'level_1', start: [0, 0], end: [12, 0], height: 2.8, thickness: 0.16 },
      w_west: { id: 'w_west', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 6], height: 2.8, thickness: 0.16 },
      w_east: { id: 'w_east', type: 'wall', parentId: 'level_1', start: [12, 0], end: [12, 6], height: 2.8, thickness: 0.16 },
      w_mid: { id: 'w_mid', type: 'wall', parentId: 'level_1', start: [6, 0], end: [6, 6], height: 2.8, thickness: 0.12 },
      win_bed_east: {
        id: 'win_bed_east',
        type: 'window',
        parentId: 'w_east',
        wallId: 'w_east',
        position: [3.0, 1.5, 0],
        width: 1.5,
        height: 1.3,
      },
      z_living: {
        id: 'z_living',
        type: 'zone',
        parentId: 'level_1',
        name: 'Living Room',
        polygon: [[0.15, 0.15], [5.85, 0.15], [5.85, 5.85], [0.15, 5.85]],
      },
      z_bedroom: {
        id: 'z_bedroom',
        type: 'zone',
        parentId: 'level_1',
        name: 'Primary Bedroom',
        polygon: [[6.15, 0.15], [11.85, 0.15], [11.85, 5.85], [6.15, 5.85]],
      },
    }

    const plan = planFurnishingsAutoPopulate(house, { includeExteriorLandscaping: false })
    const merged: Record<string, SceneNodeLike> = { ...house }
    for (const c of plan.create) {
      merged[c.node.id] = c.node as SceneNodeLike
    }

    // Living Room should NOT inherit Primary Bedroom's east wall or east window!
    const livingPrompt = compileRoomRenderPrompt(merged, 'Living Room', {
      id: 'living-east',
      fromXz: [1.5, 3.0],
      lookAtXz: [5.5, 3.0],
    })
    expect(livingPrompt.visibleWindowWalls).toEqual([])
    expect(livingPrompt.sides.AHEAD).toContain('w_mid')

    // Primary Bedroom wall elevations capture the auto-placed bed & nightstands along its anchor wall
    const bedElev = projectRoomWallElevations(merged, 'Primary Bedroom', { excludeFloorCoverings: true })
    expect(bedElev.walls.length).toBe(4)
    expect(bedElev.attributions.some((a) => a.kind.startsWith('bed-'))).toBe(true)
  })

  test('Adversarial Audit Finding #1: prototype keys on plant maturity and wall id never poison dimensions with NaN or Object.prototype.name', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: '1F', level: 0, elevation: 0 },
      // Wall id "constructor" must NOT inherit Object.constructor.name ("Object") if wall node omits `name`
      constructor: {
        id: 'constructor',
        type: 'wall',
        parentId: 'lvl_1',
        start: [0, 0],
        end: [4, 0],
        height: 2.8,
        thickness: 0.16,
      },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [4, 0], end: [4, 4], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [4, 4], end: [0, 4], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 4], end: [0, 0], height: 2.8, thickness: 0.16 },
      z_room: {
        id: 'z_room',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Botanical Study',
        polygon: [[0.1, 0.1], [3.9, 0.1], [3.9, 3.9], [0.1, 3.9]],
      },
      plt_tostring: {
        id: 'plt_tostring',
        type: 'furnishings:plant',
        plantKind: 'plant-fiddle-leaf-fig',
        name: 'Fig ToString',
        parentId: 'lvl_1',
        zoneName: 'Botanical Study',
        position: [1.2, 0, 0.42],
        maturity: 'toString' as unknown as 'mature',
        canopyRadiusM: 0.35,
        heightM: 1.5,
      },
      plt_ctor: {
        id: 'plt_ctor',
        type: 'furnishings:plant',
        plantKind: 'plant-snake-planter',
        name: 'Snake Constructor',
        parentId: 'lvl_1',
        zoneName: 'Botanical Study',
        position: [2.8, 0, 0.36],
        maturity: 'constructor' as unknown as 'mature',
        canopyRadiusM: 0.25,
        heightM: 0.9,
      },
    }

    const elev = projectRoomWallElevations(scene, 'Botanical Study')
    const northWall = elev.walls.find((w) => w.wallId === 'constructor')!
    expect(northWall).toBeDefined()
    expect(northWall.name).toBe('North exterior wall')
    expect(northWall.name).not.toBe('Object')

    expect(elev.attributions.length).toBe(2)
    for (const attr of elev.attributions) {
      expect(Number.isFinite(attr.widthM)).toBe(true)
      expect(Number.isFinite(attr.depthM)).toBe(true)
      expect(Number.isFinite(attr.heightM)).toBe(true)
      expect(Number.isFinite(attr.runM)).toBe(true)
      expect(Number.isFinite(attr.interiorLeftOffsetM)).toBe(true)
      expect(Number.isFinite(attr.interiorRightOffsetM)).toBe(true)
    }

    const prompt = compileRoomRenderPrompt(scene, 'Botanical Study', {
      id: 'north-cam',
      fromXz: [2.0, 3.2],
      lookAtXz: [2.0, 0.2],
    })
    expect(prompt.mustAppearBlock).toContain('Fig ToString (0.70m x 0.70m)')
    expect(prompt.mustAppearBlock).not.toContain('NaN')
  })

  test('Adversarial Audit Findings #2 & #3: L-shaped room clips continuous exterior walls without leaking neighbor windows/offsets or bleeding unassigned wall-inset items', () => {
    const lHouse: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: '1F', level: 0, elevation: 0 },
      // 8m x 8m continuous outer shell where SE quadrant [4..8]x[4..8] is a separate Corner Bedroom
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [8, 0], height: 2.8, thickness: 0.16 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [8, 0], end: [8, 8], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [8, 8], end: [0, 8], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 8], end: [0, 0], height: 2.8, thickness: 0.16 },
      w_cut_h: { id: 'w_cut_h', type: 'wall', parentId: 'lvl_1', start: [4, 4], end: [8, 4], height: 2.8, thickness: 0.15 },
      w_cut_v: { id: 'w_cut_v', type: 'wall', parentId: 'lvl_1', start: [4, 4], end: [4, 8], height: 2.8, thickness: 0.15 },
      // Window on continuous w_e at z = 6.0 (strictly inside SE Corner Bedroom, NOT in L-Shaped Great Room!)
      win_se_bed: {
        id: 'win_se_bed',
        type: 'window',
        parentId: 'w_e',
        wallId: 'w_e',
        position: [6.0, 1.5, 0],
        width: 1.4,
        height: 1.3,
      },
      z_lroom: {
        id: 'z_lroom',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'L-Shaped Great Room',
        polygon: [
          [0.1, 0.1],
          [7.9, 0.1],
          [7.9, 3.925],
          [3.925, 3.925],
          [3.925, 7.9],
          [0.1, 7.9],
        ],
      },
      z_se_bed: {
        id: 'z_se_bed',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Corner Bedroom',
        polygon: [
          [4.075, 4.075],
          [7.9, 4.075],
          [7.9, 7.9],
          [4.075, 7.9],
        ],
      },
      // Console on L-Room's clipped South wall [4, 8] -> [0, 8] centered at x = 2.0 (width 1.0m -> x = 1.5..2.5)
      console_lroom_south: {
        id: 'console_lroom_south',
        type: 'furnishings:item',
        itemKind: 'console-table',
        name: 'South Wing Console',
        parentId: 'lvl_1',
        roomName: 'L-Shaped Great Room',
        position: [2.0, 0, 7.7],
        rotation: Math.PI,
        widthM: 1.0,
        depthM: 0.36,
        heightM: 0.8,
      },
      // Unassigned wall TV inside L-Room's own West exterior wall inset (x = 0.08 < 0.10 polygon inset) -> MUST belong to L-Room
      tv_lroom_west_inset: {
        id: 'tv_lroom_west_inset',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        mountStyle: 'wall-mount',
        name: 'Great Room West OLED',
        parentId: 'lvl_1',
        position: [0.08, 1.15, 2.0],
        rotation: Math.PI / 2,
        widthM: 1.45,
        depthM: 0.06,
        heightM: 0.83,
      },
      // Unassigned wall TV on Corner Bedroom's side of shared partition w_cut_v (x = 4.04 inside [4.0, 4.075] inset) -> MUST NOT bleed into L-Room!
      tv_bed_partition_inset: {
        id: 'tv_bed_partition_inset',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        mountStyle: 'wall-mount',
        name: 'Bedroom Partition OLED',
        parentId: 'lvl_1',
        position: [4.04, 1.15, 6.0],
        rotation: Math.PI / 2,
        widthM: 1.2,
        depthM: 0.06,
        heightM: 0.7,
      },
      // Unassigned wall sconce on continuous w_e at [7.92, 4.10] (10cm past L-Room's z=4.0 clipped endpoint into Corner Bedroom!) -> MUST NOT bleed into L-Room!
      sconce_bed_past_clip: {
        id: 'sconce_bed_past_clip',
        type: 'furnishings:item',
        itemKind: 'light-wall-sconce',
        name: 'Bedroom East Sconce',
        parentId: 'lvl_1',
        position: [7.92, 1.6, 4.1],
        rotation: -Math.PI / 2,
        widthM: 0.18,
        depthM: 0.14,
        heightM: 0.32,
      },
    }

    const lElev = projectRoomWallElevations(lHouse, 'L-Shaped Great Room')
    const lEast = lElev.walls.find((w) => w.wallId === 'w_e')!
    const lSouth = lElev.walls.find((w) => w.wallId === 'w_s')!
    expect(lEast.lengthM).toBeCloseTo(4.0, 5)
    expect(lEast.openingIntervals).toEqual([])
    expect(lSouth.lengthM).toBeCloseTo(4.0, 5)
    expect(lSouth.startXz).toEqual([4, 8])
    expect(lSouth.endXz).toEqual([0, 8])

    // Facing South wall [4, 8] -> [0, 8] from inside L-Room: East (x=4) is LEFT (0m), West (x=0) is RIGHT (4m).
    // Console spanning x = 1.5..2.5 sits at interiorLeftOffsetM = 4.0 - 2.5 = 1.50m (zero +4.0m unclipped shift!).
    const southConsole = lElev.attributions.find((a) => a.nodeId === 'console_lroom_south')!
    expect(southConsole.wallId).toBe('w_s')
    expect(southConsole.interiorLeftOffsetM).toBeCloseTo(1.5, 5)
    expect(southConsole.interiorRightOffsetM).toBeCloseTo(2.5, 5)

    // Unassigned West exterior inset TV belongs to L-Room; Bedroom's unassigned partition/clipped-endpoint items do NOT bleed!
    expect(lElev.attributions.some((a) => a.nodeId === 'tv_lroom_west_inset')).toBe(true)
    expect(lElev.attributions.some((a) => a.nodeId === 'tv_bed_partition_inset')).toBe(false)
    expect(lElev.attributions.some((a) => a.nodeId === 'sconce_bed_past_clip')).toBe(false)
    expect(lElev.unattributedNodeIds).not.toContain('tv_bed_partition_inset')
    expect(lElev.unattributedNodeIds).not.toContain('sconce_bed_past_clip')

    // Corner Bedroom claims its own unassigned items and East window cleanly
    const bedElev = projectRoomWallElevations(lHouse, 'Corner Bedroom')
    expect(bedElev.attributions.some((a) => a.nodeId === 'tv_bed_partition_inset')).toBe(true)
    expect(bedElev.attributions.some((a) => a.nodeId === 'sconce_bed_past_clip')).toBe(true)
    expect(bedElev.attributions.some((a) => a.nodeId === 'tv_lroom_west_inset')).toBe(false)

    // Camera in L-Room looking East toward w_e sees NO windows and does NOT list Bedroom's OLED in mustAppearBlock
    const lPrompt = compileRoomRenderPrompt(lHouse, 'L-Shaped Great Room', {
      id: 'lroom-east',
      fromXz: [2.0, 2.0],
      lookAtXz: [7.8, 2.0],
    })
    expect(lPrompt.visibleWindowWalls).toEqual([])
    expect(lPrompt.solidWallIds).toContain('w_e')
    expect(lPrompt.mustAppearBlock).toContain('Great Room West OLED')
    expect(lPrompt.mustAppearBlock).not.toContain('Bedroom Partition OLED')
  })
})

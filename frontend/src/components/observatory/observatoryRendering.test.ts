import { describe, expect, it } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderMaterial } from "three";
import { fitClippingPlanes, initialTerritories, prepareTerritorialRendering } from "./observatoryRendering";

describe("native territory depth and rendering", () => {
  it("stages rear islands without copying coordinates, losing territories or replacing front records", () => {
    const front = [[[0, 0], [5, 0], [0, 5], [0, 0]]], rear = [[[175, 0], [180, 0], [175, 5], [175, 0]]];
    const feature = { type: "Feature" as const, properties: { iso3: "AAA" }, geometry: { type: "MultiPolygon" as const, coordinates: [front, rear] } };
    const { all, facing } = initialTerritories([feature], 0, 0, .2);
    expect(all).toHaveLength(2); expect(facing).toHaveLength(1);
    expect(facing[0]).toBe(all[0]); expect(all[0].geometry.coordinates).toBe(front); expect(all[1].geometry.coordinates).toBe(rear);
    expect(all.every(part => part.properties === feature.properties)).toBe(true);
  });
  it("resolves subpixel contour depth that the original scene clipping quantized together", () => {
    const camera = new PerspectiveCamera();
    const depth24 = (distance: number, near: number, far: number) => Math.round((far / (far - near) - far * near / ((far - near) * distance)) * (2 ** 24 - 1));
    expect(depth24(200, .05, 125000)).toBe(depth24(199.999, .05, 125000));
    fitClippingPlanes(camera, 100, 5.5);
    expect(camera.near).toBe(5); expect(camera.far).toBe(850);
    expect(depth24(200, camera.near, camera.far)).not.toBe(depth24(199.999, camera.near, camera.far));
    expect(camera.near).toBeLessThan(65); // Closest permitted surface at manual zoom.
  });
  it("keeps native geometry, protects horizon-crossing regions and culls only wholly hidden territories", () => {
    const scene = new Scene(), camera = new PerspectiveCamera(); camera.position.set(0, 0, 300);
    function territory(z: number) {
      const group = new Group() as Group & { __globeObjType: string }; group.__globeObjType = "polygon";
      const geometry = new BufferGeometry(); geometry.setAttribute("position", new Float32BufferAttribute([-2, -2, z, 2, 2, z], 3));
      const side = new MeshBasicMaterial(), cap = new MeshBasicMaterial(), mesh = new Mesh(geometry, [side, cap]); mesh.scale.setScalar(1.004);
      const stroke = new LineSegments(geometry, new LineBasicMaterial()); group.add(mesh, stroke); scene.add(group);
      return { group, geometry, mesh, side, cap, stroke };
    }
    const front = territory(100), back = territory(-100), horizon = territory(0);
    const atmosphere = new Mesh(new BufferGeometry(), new ShaderMaterial({ uniforms: { coefficient: { value: .1 }, power: { value: 3.5 } } })) as Mesh<BufferGeometry, ShaderMaterial> & { __globeObjType: string };
    atmosphere.__globeObjType = "atmosphere"; scene.add(atmosphere);
    let expected = 3;
    const dispose = prepareTerritorialRendering(scene, camera, 100, () => expected);
    scene.onBeforeRender(null!, scene, camera, null!, null!, null!);
    expect(front.group.visible).toBe(true); expect(back.group.visible).toBe(false); expect(horizon.group.visible).toBe(true);
    expect(front.mesh.geometry).toBe(front.geometry); expect(front.side.visible).toBe(false);
    expect(front.cap.polygonOffset).toBe(true); expect(front.stroke.material.depthWrite).toBe(false);
    expect(atmosphere.material.uniforms.coefficient.value).toBe(.2); expect(atmosphere.material.uniforms.power.value).toBe(2.6);
    const later = territory(-100); expected++;
    scene.onBeforeRender(null!, scene, camera, null!, null!, null!);
    expect(later.group.visible).toBe(false); expect(later.cap.polygonOffset).toBe(true);
    front.mesh.scale.setScalar(1.028); scene.onBeforeRender(null!, scene, camera, null!, null!, null!);
    expect(front.side.visible).toBe(true);
    camera.position.z = -300; scene.onBeforeRender(null!, scene, camera, null!, null!, null!);
    expect(back.group.visible).toBe(true); expect(front.group.visible).toBe(false);
    dispose();
  });
});

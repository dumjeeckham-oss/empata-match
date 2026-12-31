// @vitest-environment node
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WORK_PURCHASES_COLLECTION } from "@/lib/collectionNames";

const enabled = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
describe.skipIf(!enabled)("구매 보드 직원 권한과 사진 삭제", () => {
  let environment: RulesTestEnvironment;
  beforeAll(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":");
    environment = await initializeTestEnvironment({ projectId: "demo-purchase-board", firestore: { host, port: Number(port), rules: readFileSync("firestore.rules", "utf8") } });
  });
  afterAll(async () => { await environment?.cleanup(); });
  it.each(["admin", "social_worker"])("%s는 항목과 사진을 생성·조회·삭제할 수 있다", async role => {
    const db = environment.authenticatedContext(`synthetic-${role}`, { role }).firestore();
    const ref = doc(db, WORK_PURCHASES_COLLECTION, `synthetic-${role}`);
    await assertSucceeds(setDoc(ref, { name: "합성 제품", purpose: "테스트", url: "", photo: "data:image/jpeg;base64,YQ==" }));
    expect((await assertSucceeds(getDoc(ref))).data()?.photo).toBeTruthy();
    await assertSucceeds(deleteDoc(ref));
    expect((await getDoc(ref)).exists()).toBe(false);
  });
  it.each(["roleless", "anonymous", "signedout"])("%s는 읽기·생성·삭제가 거부된다", async kind => {
    const db = kind === "signedout" ? environment.unauthenticatedContext().firestore() : environment.authenticatedContext(`synthetic-${kind}`, kind === "anonymous" ? { firebase: { sign_in_provider: "anonymous" } } : {}).firestore();
    const ref = doc(db, WORK_PURCHASES_COLLECTION, "synthetic-protected");
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { name: "합성 제품" }));
    await assertFails(deleteDoc(ref));
  });
});

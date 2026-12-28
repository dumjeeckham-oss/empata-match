import { describe, expect, it } from "vitest";
import type { ServiceUser } from "@/types";
import { getReinfoUserFields } from "./newUserReinfo";

describe("재안내 확인서 자동입력", () => {
  const user = { name: "테스트 이용자", birthDate: "2000-01-03", gender: "여성", address: "부천시 테스트로 10", guardianName: "테스트 보호자", guardianRelation: "모", serviceStartDate: "2026-12-23" } as ServiceUser;
  it("선택 이용자의 생년월일을 불러온다", () => expect(getReinfoUserFields(user, []).birthDate).toBe("2000-01-03"));
  it("선택 이용자의 성별을 불러온다", () => expect(getReinfoUserFields(user, []).gender).toBe("여성"));
  it("선택 이용자의 주소를 불러온다", () => expect(getReinfoUserFields(user, []).address).toBe("부천시 테스트로 10"));
  it("선택 이용자의 보호자 성명을 불러온다", () => expect(getReinfoUserFields(user, []).guardianName).toBe("테스트 보호자"));
  it("선택 이용자의 보호자 관계를 불러온다", () => expect(getReinfoUserFields(user, []).guardianRelation).toBe("모"));
  it("최초 서비스 제공일을 불러온다", () => expect(getReinfoUserFields(user, []).serviceStartDate).toBe("2026-12-23"));
  it("재계약 후에도 가장 이른 최초 제공일을 사용한다", () => {
    const historical = { ...user, contractHistory: [{ id: "first", startDate: "2025-01-01", status: "서비스중", endDate: "2025-12-31" }] } as ServiceUser;
    expect(getReinfoUserFields(historical, []).serviceStartDate).toBe("2025-01-01");
  });
});

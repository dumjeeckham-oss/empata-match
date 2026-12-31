import { IntegratedToolFrame } from "@/components/IntegratedToolFrame";
import { CASE_MANAGEMENT_SCALE_URL } from "@/lib/integratedTools";

export default function CaseManagementScale() {
  return <IntegratedToolFrame title="사례관리 척도조사" description="척도 발송, 응답, 결과 비교 화면을 동백 앱 안에서 이용할 수 있습니다." src={CASE_MANAGEMENT_SCALE_URL} />;
}

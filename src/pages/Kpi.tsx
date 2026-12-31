import { IntegratedToolFrame } from "@/components/IntegratedToolFrame";
import { KPI_APP_URL } from "@/lib/integratedTools";

export default function Kpi() {
  return <IntegratedToolFrame title="2027 성과관리(KPI)" description="동백 앱 안에서 성과관리 화면을 이용할 수 있습니다." src={KPI_APP_URL} />;
}

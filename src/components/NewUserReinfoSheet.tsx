import dongbaekLogo from "@/assets/dongbaek-logo.png";
import "./NewUserReinfoSheet.css";

export type ReinfoFields = {
  name: string; birthDate: string; gender: string; address: string; guardianName: string;
  guardianRelation: string; serviceStartDate: string; workerName: string; workerPhone: string;
  voucherReference: string; copaymentAmount: string; disabilityType: string; serviceTypes: string;
  staffName: string; method: string; psychiatricExam: string; medication: string;
};
const box = (selected: boolean) => selected ? "☑" : "□";

export function NewUserReinfoSheet({ fields }: { fields: ReinfoFields }) {
  return <article className="reinfo-sheet" aria-label="신규이용자 재안내 확인서">
    <div className="reinfo-heading"><p>장애인 활동지원 서비스</p><h2>신규이용자 재안내 확인서</h2></div>
    <table className="reinfo-profile">
      <colgroup><col style={{ width: "26%" }} /><col style={{ width: "22%" }} /><col style={{ width: "23%" }} /><col style={{ width: "22%" }} /><col style={{ width: "7%" }} /></colgroup>
      <tbody>
        <tr><th>이용자 성명</th><td>{fields.name}</td><th>생년월일/성별</th><td>{fields.birthDate}</td><td>{fields.gender}</td></tr>
        <tr className="reinfo-address"><th>거주지 주소</th><td colSpan={4}>{fields.address}</td></tr>
        <tr><th>보호자 성명/관계</th><td>{[fields.guardianName, fields.guardianRelation].filter(Boolean).join(" / ")}</td><th>활동지원사 성명</th><td colSpan={2}>{fields.workerName}</td></tr>
        <tr className="reinfo-service"><th>최초서비스제공일</th><td>{fields.serviceStartDate}</td><th>재안내 시행일시</th><td colSpan={2}><span>20　　.　　.　　.</span><br /><span>시간: 　　　　</span></td></tr>
        <tr><th>재안내 방법</th><td colSpan={4} className="reinfo-method">{box(fields.method === "방문")} 방문(자택/회사/복지관/기타)　{box(fields.method === "내방")} 내방(서비스기관 사무실) {box(fields.method === "수집")} 수집</td></tr>
      </tbody>
    </table>
    <section className="reinfo-main">
      <h3>◈ 재안내 주요사항 ◈</h3>
      <div className="reinfo-copy">
        <p>◆ 교육내용 : 장애인활동지원 바우처 서비스 사용 관련 전반</p>
        <p>- 부정수급(부정사용시 처벌내용) 및 이용 한도에 관한 내용<br />　(서비스 시간에 한해 바우처결제 가능)</p>
        <p>- 모니터링 실시에 관한 내용 (분기별 1회 유선 또는 방문실시 예정)</p>
        <p>- 부대 비용 산정에 관한 내용 (대중교통 이용, 외출진행시 비용 지출)</p>
        <p>- 계약체결 및 서비스 제공계획에 대한 내용 (계약서 및 계획서, 상호협력동의서 내용 전달)</p>
        <p>- 급여 내용의 변경 관련 사전 공지 및 처리 과정<br />　(활동지원사 변경 및 급여내용 변경에 대한 사항, 신고의무 사항)</p>
        <p>- 서비스 제공 중 손해배상책임에 대한 내용 (배상 및 상해보험 안내)</p>
        <p>- 활동지원서비스 급여 제공에 대한 내용<br />　이용자 본인 외 가족 및 동거인 대상 급여제공 금지<br />　본인부담금 납부방법, 결제 처리과정 등</p>
        <p>- 급여이용: 급여범위, 급여제공확인, 서비스요구 방법 및 지켜야 할 사항(성추행 금지 등), 주의사항<br />　활동지원기관 및 활동지원인력의 역할, 활동지원 인력 교체 요구 방법 등</p>
        <p>- 기타 활동지원사 간 상호협조 요청<br />　(호칭사용 및 변경사항 사전 공지, 이용자와 활동지원인력 간 금전거래 금지 등)</p>
        <p>- 현재 정신질환 치료 유무 확인(의학적 치료 중인 상황에서 임의로 ”약 복용 중단하는 경우”<br />　활동지원 급여 제공 거부 가능)</p>
        <p>- 이용자와 활동지원인력 간 금전거래 금지 등</p>
        <p>- 기타 필요한 사항</p>
        <p>◆ 안내사항</p>
        <p>- 급여 제공 및 비용 산정의 일반원칙　　 - 돌봄서비스 제공 일반원칙(공통 서비스제공 기준)<br />- 장애인활동지원사업 서비스 표준　　　 - 고충처리 안내 / 고충처리 지침</p>
      </div>
      <table className="reinfo-screening"><tbody><tr><th>정신질환 진단</th><td>{box(fields.psychiatricExam === "유")} 유　{box(fields.psychiatricExam === "무")} 무</td><th>정신과 약물 복용</th><td>{box(fields.medication === "유")} 유　{box(fields.medication === "무")} 무</td></tr></tbody></table>
    </section>
    <p className="reinfo-confirm">위와 같이 장애인 활동지원 서비스 신규 이용자에 대한 주요사항을<br />동백장애인활동지원센터로 부터 재안내 받았음을 확인합니다.</p>
    <div className="reinfo-signatures">
      <p className="reinfo-date">20　　년　　월　　일</p>
      <p className="reinfo-sign">이용자(또는 보호자): <span> (인)</span></p>
      <p className="reinfo-sign">안내자(전담관리인력): <span>{fields.staffName}　(인)</span></p>
      <aside className="reinfo-reference" aria-label="이용자 서비스 참고사항">
        <strong>참고사항</strong>
        <div>바우처구간{fields.voucherReference && `　${fields.voucherReference}`}</div>
        <div>본인분담금{fields.copaymentAmount && `　${fields.copaymentAmount}`}</div>
        <div>장애유형{fields.disabilityType && `　${fields.disabilityType}`}</div>
        <div>서비스 종류{fields.serviceTypes && `　${fields.serviceTypes}`}</div>
        <div>활동지원사{(fields.workerName || fields.workerPhone) && `　${[fields.workerName, fields.workerPhone].filter(Boolean).join(" · ")}`}</div>
      </aside>
    </div>
    <img className="reinfo-logo" src={dongbaekLogo} alt="부천의료복지사회적협동조합 동백 장애인활동지원센터" />
  </article>;
}

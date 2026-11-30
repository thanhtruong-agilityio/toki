import { ReferenceLine } from "./ReferenceLine";

// The sample line and the seven faces of the self-hosted fonts spec (R10).
const SAMPLE_LINE =
  "Tiếng Việt: à ả ã á ạ ă ằ ẳ ẵ ắ ặ â ầ ẩ ẫ ấ ậ đ è ẻ ẽ é ẹ ê ề ể ễ ế ệ ì ỉ ĩ í ị ò ỏ õ ó ọ ô ồ ổ ỗ ố ộ ơ ờ ở ỡ ớ ợ ù ủ ũ ú ụ ư ừ ử ữ ứ ự ỳ ỷ ỹ ý ỵ ĐƯỜNG NGUYỄN HUỆ";

const FACES = [
  ["Be Vietnam Pro", 400],
  ["Be Vietnam Pro", 500],
  ["Be Vietnam Pro", 600],
  ["Be Vietnam Pro", 700],
  ["Bricolage Grotesque", 600],
  ["Bricolage Grotesque", 700],
  ["JetBrains Mono", 500],
] as const;

export function FontsSection() {
  return (
    <section
      className="pv-section"
      data-section="fonts"
      data-count={FACES.length}
    >
      <h2 className="pv-heading">Fonts</h2>
      <ReferenceLine section="fonts" />
      <div className="pv-fonts">
        {FACES.map(([family, weight]) => (
          <div
            className="pv-font"
            key={`${family} ${weight}`}
            data-font={`${family} ${weight}`}
          >
            <span className="pv-font-name">
              {family} {weight}
            </span>
            <span
              className="pv-font-sample"
              style={{ fontFamily: `"${family}"`, fontWeight: weight }}
            >
              {SAMPLE_LINE}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

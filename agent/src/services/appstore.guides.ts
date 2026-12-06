// ZenPanel - Hướng dẫn sử dụng sau khi cài cho từng ứng dụng trong App Store
// Bước đầu tiên luôn là mở app: dùng "Link public" (Cloudflare Tunnel riêng của app) hoặc IP:cổng.

export interface AppGuide {
  /** Tài khoản / mật khẩu mặc định cần biết */
  credentials?: string;
  steps: string[];
}

const OPEN = 'Bấm "Truy cập" trên thẻ ứng dụng → "Bật link public" để có địa chỉ https://...trycloudflare.com mở được từ mọi nơi (hoặc mở cổng tường lửa để vào bằng IP:cổng).';

export const APP_GUIDES: Record<string, AppGuide> = {
  'code-server': {
    credentials: 'Mật khẩu đăng nhập: tham số "Mật khẩu" lúc cài (xem lại trong "Cấu hình lại").',
    steps: [OPEN, 'Nhập mật khẩu để vào VS Code trên trình duyệt.', 'Thư mục làm việc mặc định là /home/coder (lưu trong volume, không mất khi cập nhật).', 'Cài extension như VS Code bình thường ở thanh bên trái.'],
  },
  n8n: {
    steps: [
      OPEN,
      '⏳ Lưu ý 502 Bad Gateway: n8n mất khoảng 30-45 giây để khởi tạo database lần đầu. Nếu thấy 502, hãy đợi thêm 30 giây rồi F5 làm mới lại trang.',
      '🌐 Domain riêng cố định: Link *.trycloudflare.com là link tạm thời ngẫu nhiên. Để dùng domain riêng (ví dụ n8n.yourdomain.com), vào tab Websites → Thêm Website (Reverse Proxy) trỏ về cổng 5678.',
      '🔗 Webhook URL: Bấm nút "Thiết lập n8n" để ZenPanel tự động đồng bộ Webhook URL khớp với link public (bắt buộc để webhook, form và trigger chạy từ bên ngoài).',
      '🤖 KẾT NỐI AI GATEWAY VỚI N8N (CHUẨN 100% KHÔNG LỖI):',
      '  1. Trong n8n: Vào menu Credentials → Add Credential → Chọn "OpenAI" (KHÔNG chọn Anthropic/Gemini vì Gateway chuẩn hoá giao thức OpenAI).',
      '  2. Base URL: http://host.docker.internal:8000/zen/v1 (Nếu dùng ZenPanel Gateway có xoay vòng acc) HOẶC http://host.docker.internal:4000/v1 (Nếu dùng LiteLLM). TUYỆT ĐỐI KHÔNG dùng localhost vì container Docker không hiểu.',
      '  3. API Key: Lấy API Key trong tab Cài đặt → AI Gateway (hoặc LiteLLM master key).',
      '  4. Trong Workflow: Kéo node "AI Agent" + gắn node "OpenAI Chat Model" vào cổng Model.',
      '  5. ⚠️ MẪU CHỐT Ô MODEL: Bấm vào biểu tượng bút/chuyển đổi cạnh ô "Model" sang chế độ "Expression (Custom Model Name)" để gõ model mong muốn:',
      '     • gemini/gemini-3.5-flash-lite (Google Gemini 3.5 Flash Lite siêu nhanh, chuẩn mới nhất)',
      '     • anthropic/claude-sonnet-5-5 (Claude thông minh bậc nhất)',
      '     • openai/gpt-4o',
      '     • agent/coder (Sub-Agent của ZenPanel tự nạp system prompt)',
      '     • auto (ZenPanel tự động phân luồng & chuyển đổi khi quá tải/hết quota)',
      '  6. Kiểm tra kết nối: Chạy thử workflow, mở tab "Hoạt động" trong AI Gateway trên ZenPanel để xem log request nhảy về realtime kèm số token và độ trễ ms.',
    ],
  },
  wordpress: {
    steps: [OPEN, 'Chọn ngôn ngữ, đặt tên site và tạo tài khoản quản trị WordPress.', 'Database đã được ZenPanel tạo sẵn (MariaDB riêng), không cần nhập.'],
  },
  grafana: { credentials: 'admin / admin (Grafana bắt đổi mật khẩu ở lần đăng nhập đầu).', steps: [OPEN, 'Thêm Data source (Prometheus, MySQL, PostgreSQL...) rồi tạo dashboard.'] },
  portainer: { steps: [OPEN, 'Tạo tài khoản admin trong 5 phút đầu sau khi cài (quá hạn thì bấm Khởi động lại app).', 'Chọn môi trường "Docker" local để quản lý container.'] },
  'uptime-kuma': { steps: [OPEN, 'Tạo tài khoản admin ở lần đầu.', 'Thêm monitor cho website / cổng / ping và cấu hình thông báo Telegram, Discord...'] },
  gitea: { steps: [OPEN, 'Trang cài đặt lần đầu: giữ SQLite3, sửa "Base URL" thành link public, tạo tài khoản admin ở cuối trang.'] },
  filebrowser: {
    credentials: 'Tài khoản mặc định: admin / admin (Đổi mật khẩu ngay trong Settings → Profile).',
    steps: [
      OPEN,
      'Đăng nhập với tài khoản mặc định: admin / admin.',
      'Duyệt toàn bộ tệp tin VPS tại thư mục /srv.',
      'Hỗ trợ xem trước ảnh gallery, phát nhạc và video streaming trực tiếp, tạo link chia sẻ file có mật khẩu & thời hạn.',
    ],
  },
  nextcloud: { steps: [OPEN, 'Tạo tài khoản admin, chọn SQLite (đơn giản) hoặc nhập MySQL/PostgreSQL từ mục Databases.', 'Thêm domain/link public vào "trusted_domains" nếu Nextcloud báo truy cập không tin cậy.'] },
  ghost: { steps: ['Đặt tham số "URL website" đúng link public rồi bấm "Cấu hình lại".', 'Vào <link>/ghost để tạo tài khoản quản trị.'] },
  jellyfin: { steps: [OPEN, 'Làm theo trình hướng dẫn: tạo tài khoản, thêm thư viện từ thư mục /media.'] },
  dozzle: { steps: [OPEN, 'Xem log realtime của mọi container trên máy chủ.'] },
  qbittorrent: { credentials: 'admin / mật khẩu tạm in trong log container (Docker → Log).', steps: [OPEN, 'Đổi mật khẩu trong Tools → Options → Web UI.'] },
  syncthing: { steps: [OPEN, 'Đặt mật khẩu GUI trong Actions → Settings → GUI.', 'Thêm thiết bị bằng Device ID rồi chia sẻ thư mục.'] },
  memos: { steps: [OPEN, 'Tài khoản đầu tiên tạo ra là admin.'] },
  'it-tools': { steps: [OPEN] },
  adminer: { steps: [OPEN, 'Server: host.docker.internal:<cổng database>, user root/postgres và mật khẩu xem ở mục Databases.'] },
  phpmyadmin: { steps: [OPEN, 'Server: host.docker.internal:<cổng MySQL/MariaDB>, user root và mật khẩu xem ở mục Databases.'] },
  'mongo-express': { steps: ['Sửa "MongoDB URL" đúng mật khẩu root của MongoDB (mục Databases) rồi "Cấu hình lại".', OPEN] },
  mysql: { steps: ['Quản lý database, user, chuỗi kết nối trong mục Databases.', 'Máy khác muốn kết nối: dùng Host bên ngoài + cổng, và mở cổng trong mục Databases.'] },
  mariadb: { steps: ['Quản lý database, user, chuỗi kết nối trong mục Databases.'] },
  postgres: { steps: ['Quản lý database, user, chuỗi kết nối trong mục Databases.'] },
  redis: { steps: ['Kết nối: redis://default:<mật khẩu>@<host>:<cổng>. Xem trong mục Databases.'] },
  mongodb: { steps: ['Kết nối: mongodb://root:<mật khẩu>@<host>:<cổng>/. Xem trong mục Databases.'] },
  litellm: {
    credentials: 'API key: "sk-" + master key đặt lúc cài (xem trong "Cấu hình lại").',
    steps: [
      'Lưu API key của ChatGPT / Claude / Gemini / OpenRouter / NVIDIA trong Cài đặt → AI, rồi bấm "Cấu hình lại" gateway.',
      'Endpoint chuẩn OpenAI: http://<host>:<cổng>/v1 (trong Docker: http://host.docker.internal:<cổng>/v1).',
      'Tên model: openai/gpt-4o, anthropic/claude-sonnet-5-5, gemini/gemini-3.5-flash-lite, openrouter/<model>, nvidia_nim/<model>.',
      'Dùng cho n8n, Flowise, AnythingLLM, Open WebUI... bằng cách chọn nhà cung cấp "OpenAI" và đổi Base URL.',
      'Trang quản trị: http://<host>:<cổng>/ui (đăng nhập bằng master key).',
    ],
  },
  'open-webui': {
    steps: [OPEN, 'Tài khoản đầu tiên đăng ký là admin.', 'Các API key AI đã lưu trong ZenPanel được nối sẵn; đổi key thì bấm "Cấu hình lại".', 'Chọn model ở góc trên và bắt đầu chat.'],
  },
  ollama: { steps: ['Tải model: Docker → mở Terminal và chạy: docker exec -it zen-ollama ollama pull llama3.2', 'API: http://<host>:11434 (Open WebUI, n8n, Flowise kết nối được).'] },
  flowise: { steps: [OPEN, 'Tạo tài khoản ở lần đầu.', 'Thêm Credential cho ChatGPT / Claude / Gemini (hoặc ChatOpenAI với Base URL của AI Gateway), rồi kéo thả Agent / Chatflow.'] },
  'hermes-agent': {
    credentials: 'Dashboard: tài khoản và mật khẩu đặt lúc cài (xem lại trong "Cấu hình lại"). API: Bearer = "API key của Hermes".',
    steps: [
      OPEN,
      'Đăng nhập Dashboard bằng tài khoản vừa đặt (cổng 9119). Dữ liệu, kỹ năng và bộ nhớ nằm trong volume /opt/data, không mất khi cập nhật.',
      'Key ChatGPT / Claude đã lưu trong ZenPanel được nạp sẵn. Muốn đổi model hoặc nhà cung cấp, chạy trình cài đặt một lần: Docker → Terminal → docker exec -it <tên container> hermes setup.',
      'API chuẩn OpenAI nằm ở http://<host>:<cổng API>/v1 (cổng 8642), dùng "API key của Hermes" làm Bearer. Đổi key thì bấm "Cấu hình lại".',
    ],
  },
  anythingllm: { steps: [OPEN, 'Trình hướng dẫn đầu tiên: chọn LLM Provider (OpenAI, Anthropic, Gemini, OpenRouter, NVIDIA NIM hoặc "Generic OpenAI" = AI Gateway).', 'Tạo Workspace, tải tài liệu lên để chat với tài liệu.'] },
  nginx: { steps: [OPEN, 'Đặt file website vào volume html (Docker → Volumes) hoặc dùng mục Websites để chạy site trực tiếp trên máy chủ.'] },
  cloudflared: { steps: ['Tạo Tunnel trong Cloudflare Zero Trust → Networks → Tunnels, copy Token khi chọn "Docker".', 'Thêm Public Hostname trỏ tới http://localhost:<cổng app> để có domain riêng cố định.'] },
  '9router': {
    steps: [
      OPEN,
      'Mở Dashboard 9Router ở cổng đã chọn (mặc định 20128) để cấu hình Provider / OAuth / Combos.',
      'Để điều phối qua ZenPanel: vào AI Gateway → Nhà cung cấp & Keys → chọn 9Router (Self-Hosted) và trỏ URL http://127.0.0.1:<cổng>/v1.',
    ],
  },
  crawl4ai: {
    steps: [
      OPEN,
      'Mở http://<host>:<cổng>/playground để thử crawl URL sang Markdown hoặc gọi POST /crawl từ AI Agent / n8n.',
    ],
  },
  beszel: {
    steps: [
      OPEN,
      'Tạo tài khoản admin ở lần truy cập đầu tiên, sau đó bấm "+ Add System" để lấy lệnh gắn agent lên các VPS cần theo dõi.',
    ],
  },
  pocketbase: {
    steps: [
      OPEN,
      'Truy cập <link>/_/ để mở trang quản trị Admin UI và tạo tài khoản quản trị lần đầu.',
    ],
  },
};

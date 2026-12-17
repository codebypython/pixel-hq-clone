import type {
  AgentPet,
  PetSpecies,
  PixelHQState,
  YouTubeTrack,
} from './types';
import { SPECIES_META } from './pixel-sprites';

// Backward-compatible extension for workspaces created before the space filter.
declare module './types' {
  interface PixelHQState {
    showAllSpaces?: boolean;
  }
}

const CORE_SPACE = 'pixel-hq-core';
const PBL6_SPACE = 'pbl6-vietlaw';
const CHAT_ROUTE = 'src/app/api/agent-chat/route.ts';

function createPet(
  species: PetSpecies,
  data: Omit<AgentPet, 'species' | 'roleTitle' | 'model'>,
): AgentPet {
  const meta = SPECIES_META[species];

  return {
    ...data,
    species,
    roleTitle: meta.defaultRole,
    model: meta.defaultModel,
  };
}

function createTrack(
  videoId: string,
  title: string,
  channel: string,
): YouTubeTrack {
  return {
    id: `youtube-${videoId}`,
    title,
    channel,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
  };
}

/** Create a fresh, independently mutable Vietnamese student workspace. */
export function createDefaultState(): PixelHQState {
  const now = Date.now();
  const minute = 60_000;
  const day = 86_400_000;

  // Academic deadlines follow Vietnam time, regardless of the browser locale.
  const dateAfter = (days: number): string =>
    new Date(now + days * day + 7 * 60 * minute).toISOString().slice(0, 10);

  const minutesAgo = (minutes: number): number => now - minutes * minute;
  const updatedAgo = (minutes: number): string =>
    new Date(minutesAgo(minutes)).toISOString();

  return {
    theme: 'mocha',
    activeTab: 'desk',
    activeSpaceId: CORE_SPACE,
    showAllSpaces: false,
    selectedPetId: 'pet-claude',
    use24HourClock: true,

    metroLines: [
      {
        id: 'this-computer',
        name: 'THIS COMPUTER LINE',
        isOnline: true,
      },
      {
        id: 'wsl',
        name: 'WSL LINE',
        isOnline: true,
      },
    ],

    spaces: [
      {
        id: CORE_SPACE,
        name: 'Pixel HQ Core',
        lineId: 'this-computer',
        activeBranch: 'develop',
      },
      {
        id: PBL6_SPACE,
        name: 'PBL6 · VietLaw',
        lineId: 'wsl',
        activeBranch: 'develop',
      },
    ],

    pets: [
      // Intentional clash: two branches edit the same relative route in
      // different worktrees of Pixel HQ Core.
      createPet('claude', {
        id: 'pet-claude',
        name: 'Cua Kiến Trúc',
        spaceId: CORE_SPACE,
        row: 0,
        col: 0,
        status: 'working',
        hp: 92,
        sp: 78,
        branch: 'feat/agent-chat-streaming',
        activeFile: CHAT_ROUTE,
        worktreePath: 'C:/Users/Minh/dev/pixel-hq-worktrees/chat-streaming',
        subAgents: 3,
        helperBots: 2,
        shippedCount: 18,
        lastActiveAt: minutesAgo(1),
      }),
      createPet('codex', {
        id: 'pet-codex',
        name: 'Bắp Backend',
        spaceId: CORE_SPACE,
        row: 0,
        col: 1,
        status: 'needs-you',
        hp: 84,
        sp: 61,
        branch: 'fix/agent-chat-timeout',
        activeFile: CHAT_ROUTE,
        worktreePath: 'C:/Users/Minh/dev/pixel-hq-worktrees/chat-timeout',
        subAgents: 2,
        helperBots: 1,
        shippedCount: 24,
        lastActiveAt: minutesAgo(3),
      }),
      createPet('opencode', {
        id: 'pet-opencode',
        name: 'Cánh Cụt OSS',
        spaceId: CORE_SPACE,
        row: 1,
        col: 0,
        status: 'shipped',
        hp: 97,
        sp: 88,
        branch: 'feat/pixel-studio',
        activeFile: 'src/components/studio/PixelEditor.tsx',
        worktreePath: 'C:/Users/Minh/dev/pixel-hq-worktrees/pixel-studio',
        subAgents: 1,
        helperBots: 2,
        shippedCount: 31,
        lastActiveAt: minutesAgo(12),
      }),
      createPet('antigravity', {
        id: 'pet-antigravity',
        name: 'Mây Nghiên Cứu',
        spaceId: PBL6_SPACE,
        row: 0,
        col: 0,
        status: 'working',
        hp: 89,
        sp: 73,
        branch: 'feat/hybrid-legal-search',
        activeFile: 'backend/app/services/retrieval.py',
        worktreePath: '/home/minh/projects/vietlaw-worktrees/hybrid-search',
        subAgents: 4,
        helperBots: 2,
        shippedCount: 12,
        lastActiveAt: minutesAgo(2),
      }),
      createPet('hermes', {
        id: 'pet-hermes',
        name: 'Gió Điều Phối',
        spaceId: PBL6_SPACE,
        row: 0,
        col: 1,
        status: 'idle',
        hp: 95,
        sp: 91,
        branch: 'chore/ci-integration-tests',
        activeFile: '.github/workflows/integration.yml',
        worktreePath: '/home/minh/projects/vietlaw-worktrees/ci-tests',
        subAgents: 2,
        helperBots: 3,
        shippedCount: 16,
        lastActiveAt: minutesAgo(26),
      }),
      createPet('pi', {
        id: 'pet-pi',
        name: 'Pi Học Cùng',
        spaceId: CORE_SPACE,
        row: 1,
        col: 1,
        status: 'snooze',
        hp: 76,
        sp: 42,
        branch: 'feat/study-pomodoro',
        activeFile: 'src/components/study/PomodoroTimer.tsx',
        worktreePath: 'C:/Users/Minh/dev/pixel-hq-worktrees/study-timer',
        subAgents: 0,
        helperBots: 1,
        shippedCount: 9,
        lastActiveAt: minutesAgo(45),
      }),
    ],

    tasks: [
      {
        id: 'task-network-tcp',
        title: 'Hoàn thiện chương trình chat TCP đa luồng bằng Java',
        course: 'Lập trình mạng',
        status: 'doing',
        priority: 'high',
        dueDate: dateAfter(1),
        pomodorosDone: 3,
      },
      {
        id: 'task-network-report',
        title: 'Viết báo cáo thực hành Socket và chụp kết quả Wireshark',
        course: 'Lập trình mạng',
        status: 'todo',
        priority: 'medium',
        dueDate: dateAfter(3),
        pomodorosDone: 0,
      },
      {
        id: 'task-db-normalization',
        title: 'Kiểm tra phụ thuộc hàm và chuẩn hóa lược đồ đến 3NF',
        course: 'Cơ sở dữ liệu',
        status: 'review',
        priority: 'high',
        dueDate: dateAfter(2),
        pomodorosDone: 4,
      },
      {
        id: 'task-db-sql',
        title: 'Giải 15 câu SQL về JOIN, GROUP BY và truy vấn lồng',
        course: 'Cơ sở dữ liệu',
        status: 'done',
        priority: 'medium',
        dueDate: dateAfter(-1),
        pomodorosDone: 5,
      },
      {
        id: 'task-pbl6-retrieval',
        title: 'Đánh giá Recall@5 trên 50 câu hỏi pháp luật mẫu',
        course: 'PBL6 · VietLaw',
        status: 'doing',
        priority: 'high',
        dueDate: dateAfter(4),
        pomodorosDone: 6,
      },
      {
        id: 'task-pbl6-demo',
        title: 'Chuẩn bị slide và kịch bản demo giữa kỳ cho nhóm',
        course: 'PBL6 · VietLaw',
        status: 'todo',
        priority: 'high',
        dueDate: dateAfter(7),
        pomodorosDone: 0,
      },
      {
        id: 'task-architecture-cache',
        title: 'Làm bài tập ánh xạ cache trực tiếp và tính hit rate',
        course: 'Kiến trúc máy tính',
        status: 'todo',
        priority: 'medium',
        dueDate: dateAfter(5),
        pomodorosDone: 1,
      },
      {
        id: 'task-architecture-mips',
        title: 'Kiểm tra chương trình MIPS tính tổng các phần tử mảng',
        course: 'Kiến trúc máy tính',
        status: 'review',
        priority: 'low',
        dueDate: dateAfter(3),
        pomodorosDone: 2,
      },
      {
        id: 'task-pbl6-erd',
        title: 'Cập nhật ERD và tài liệu API sau buổi họp nhóm',
        course: 'PBL6 · VietLaw',
        status: 'done',
        priority: 'medium',
        dueDate: dateAfter(-2),
        pomodorosDone: 3,
      },
    ],

    exams: [
      {
        id: 'exam-network',
        course: 'Lập trình mạng',
        examDate: dateAfter(9),
        room: 'DUT · B203',
        note: 'Ca 1, 07:00. Ôn TCP/UDP, Socket Java và xử lý đa luồng.',
      },
      {
        id: 'exam-database',
        course: 'Cơ sở dữ liệu',
        examDate: dateAfter(13),
        room: 'DUT · A305',
        note: 'Ca 2, 09:30. Ôn đại số quan hệ, SQL, khóa và chuẩn hóa.',
      },
      {
        id: 'exam-architecture',
        course: 'Kiến trúc máy tính',
        examDate: dateAfter(18),
        room: 'DUT · F204',
        note: 'Ca 3, 13:00. Mang thẻ sinh viên, ôn MIPS, pipeline và cache.',
      },
    ],

    notes: [
      {
        id: 'note-network-socket',
        title: 'Java Socket · TCP client',
        folder: 'DUT/Lập trình mạng',
        updatedAt: updatedAgo(20),
        content: [
          '# TCP client bằng Java',
          '',
          'TCP truyền một luồng byte có thứ tự. Hai phía cần thống nhất cách phân tách thông điệp.',
          '',
          '```java',
          'try (Socket socket = new Socket("localhost", 8080);',
          '     PrintWriter out = new PrintWriter(socket.getOutputStream(), true);',
          '     BufferedReader in = new BufferedReader(',
          '         new InputStreamReader(socket.getInputStream()))) {',
          '    socket.setSoTimeout(5000);',
          '    out.println("Xin chào DUT!");',
          '    System.out.println(in.readLine());',
          '}',
          '```',
          '',
          '## Checklist thực hành',
          '- [x] Chạy echo server trên localhost.',
          '- [x] Kiểm tra gửi và nhận một dòng.',
          '- [ ] Xử lý timeout và trường hợp server đóng kết nối.',
          '- [ ] So sánh TCP với UDP trong báo cáo.',
        ].join('\n'),
      },
      {
        id: 'note-database-sql',
        title: 'SQL · Thống kê điểm theo lớp',
        folder: 'DUT/Cơ sở dữ liệu',
        updatedAt: updatedAgo(180),
        content: [
          '# GROUP BY và HAVING',
          '',
          '`WHERE` lọc từng dòng trước khi nhóm. `HAVING` lọc kết quả sau khi nhóm.',
          '',
          '```sql',
          'SELECT sv.ma_lop,',
          '       COUNT(DISTINCT sv.ma_sv) AS so_sinh_vien,',
          '       ROUND(AVG(kq.diem), 2) AS diem_trung_binh',
          'FROM sinh_vien AS sv',
          'JOIN ket_qua AS kq ON kq.ma_sv = sv.ma_sv',
          "WHERE kq.ma_hp = 'CSDL'",
          'GROUP BY sv.ma_lop',
          'HAVING AVG(kq.diem) >= 7',
          'ORDER BY diem_trung_binh DESC;',
          '```',
          '',
          '## Trước kỳ thi',
          '- [x] Phân biệt INNER JOIN và LEFT JOIN.',
          '- [ ] Thử dữ liệu có điểm NULL.',
          '- [ ] Ôn bao đóng tập thuộc tính và khóa ứng viên.',
          '- [ ] Làm lại bài phân rã 3NF.',
        ].join('\n'),
      },
      {
        id: 'note-pbl6-evaluation',
        title: 'PBL6 · Đánh giá truy xuất VietLaw',
        folder: 'DUT/PBL6/VietLaw',
        updatedAt: updatedAgo(65),
        content: [
          '# Đánh giá hệ thống truy xuất văn bản pháp luật',
          '',
          'Mục tiêu: so sánh BM25, tìm kiếm vector và phương án kết hợp trên cùng tập câu hỏi đã gán nhãn.',
          '',
          '```python',
          'def recall_at_k(retrieved, relevant, k=5):',
          '    relevant = set(relevant)',
          '    if not relevant:',
          '        return 0.0',
          '    hits = set(retrieved[:k]) & relevant',
          '    return len(hits) / len(relevant)',
          '```',
          '',
          '## Sprint tuần này',
          '- [x] Thống nhất định dạng mã văn bản.',
          '- [x] Tạo tập 50 câu hỏi kiểm thử.',
          '- [ ] Ghi nhận Recall@5 và độ trễ trung vị.',
          '- [ ] Kiểm tra trích dẫn điều, khoản và ngày hiệu lực.',
          '- [ ] Tổng hợp biểu đồ cho buổi báo cáo với giảng viên.',
        ].join('\n'),
      },
    ],

    customFigures: [],

    pomodoro: {
      mode: 'focus',
      focusMinutes: 25,
      breakMinutes: 5,
      remainingSeconds: 25 * 60,
      running: false,
      linkedSpaceId: CORE_SPACE,
      completedSessions: 0,
      xp: 0,
      syncMusic: true,
    },

    ambientChannels: {
      rain: 0,
      cafe: 0,
      ocean: 0,
      brown: 0,
      keystrokes: 0,
    },
    chiptunePreset: 'lofi-8bit',
    youtubeTracks: [
      createTrack(
        'jfKfPfyJRdk',
        'Lofi hip hop radio · Học bài và lập trình',
        'Lofi Girl',
      ),
      createTrack(
        '4xDzrJKXOOY',
        'Synthwave radio · Tập trung viết code',
        'Lofi Girl',
      ),
      createTrack(
        'rUxyKA_-grg',
        'Lofi hip hop radio · Thư giãn sau giờ học',
        'Lofi Girl',
      ),
    ],
    musicVolume: 0.5,
    musicMuted: false,
  };
}

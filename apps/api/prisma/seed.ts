import {
  PrismaClient,
  Role,
  PlanTier,
  SubscriptionStatus,
  RunStatus,
} from '@prisma/client';
import argon2 from 'argon2';
import { seedPracticeBankAndHistory } from './seed-questions.js';

const prisma = new PrismaClient();

interface SeedUserConfig {
  email: string;
  password: string;
  displayName: string;
  role: Role;
  plan: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  studentId?: string;
  university: string;
  major: string;
  bio: string;
}

const demoUsers: SeedUserConfig[] = [
  {
    email: 'huy.nd@edu.vn',
    password: 'password123',
    displayName: 'Nguyễn Đức Huy',
    role: Role.STUDENT,
    plan: PlanTier.FREE,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    studentId: '20210001',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Khoa học Máy tính',
    bio: 'Sinh viên năm 3 KHMT — Đang ôn luyện CTDL & Giải thuật và CSDL PostgreSQL.',
  },
  {
    email: 'linh.tt@edu.vn',
    password: 'password123',
    displayName: 'Trần Thị Linh',
    role: Role.STUDENT,
    plan: PlanTier.PREMIUM,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    studentId: '20210002',
    university: 'ĐH Công nghệ — ĐHQGHN',
    major: 'Kỹ thuật Phần mềm',
    bio: 'Hội viên Student Premium — Quan tâm Fullstack TypeScript, DevOps và AI RAG.',
  },
  {
    email: 'trang.lt@edu.vn',
    password: 'password123',
    displayName: 'Lê Thuỳ Trang',
    role: Role.STUDENT,
    plan: PlanTier.FREE,
    subscriptionStatus: SubscriptionStatus.EXPIRED,
    studentId: '20220089',
    university: 'ĐH Khoa học Tự nhiên — ĐHQG TP.HCM',
    major: 'Khoa học Dữ liệu',
    bio: 'Sinh viên ngành Khoa học Dữ liệu — Gói Premium đã hết hạn, hệ thống tự động áp dụng hạn mức FREE (Business Flow §8).',
  },
  {
    email: 'tuan.tm@hust.edu.vn',
    password: 'password123',
    displayName: 'TS. Trần Minh Tuấn',
    role: Role.LECTURER,
    plan: PlanTier.FREE,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    studentId: 'GV201501',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Khoa học Máy tính',
    bio: 'Giảng viên bộ môn Khoa học Máy tính — Phụ trách học phần OOP Java & Hệ điều hành.',
  },
  {
    email: 'bao.tq@hust.edu.vn',
    password: 'password123',
    displayName: 'ThS. Tạ Quang Bảo',
    role: Role.LECTURER,
    plan: PlanTier.PREMIUM,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    studentId: 'GV201802',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Hệ thống Thông tin',
    bio: 'Giảng viên (Gói Premium) — Phụ trách Lập trình Web Fullstack, CTDL nâng cao và tổ chức thi lập trình trực tuyến.',
  },
  {
    email: 'viet.lh@devstudy.edu.vn',
    password: 'password123',
    displayName: 'KTS. Lê Hoàng Việt',
    role: Role.LECTURER,
    plan: PlanTier.PREMIUM,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    studentId: 'GV201905',
    university: 'ĐH Công nghệ — ĐHQGHN',
    major: 'Hệ thống Phân tán & Mạng',
    bio: 'Principal Solutions Architect & Giảng viên thỉnh giảng — Chuyên gia Go, Microservices & Cloud Native.',
  },
  {
    email: 'mod@devstudy.edu.vn',
    password: 'password123',
    displayName: 'Ban Kiểm Duyệt Nội Dung',
    role: Role.MODERATOR,
    plan: PlanTier.FREE,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    university: 'DevStudy Hub',
    major: 'Kiểm duyệt học liệu',
    bio: 'Moderator chuyên trách phê duyệt học liệu PENDING và xử lý báo cáo vi phạm bản quyền/nội dung.',
  },
  {
    email: 'admin@devstudy.edu.vn',
    password: 'password123',
    displayName: 'Quản Trị Viên Hệ Thống',
    role: Role.ADMIN,
    plan: PlanTier.PREMIUM,
    subscriptionStatus: SubscriptionStatus.ACTIVE,
    university: 'DevStudy Hub',
    major: 'Vận hành hệ thống',
    bio: 'Quản trị viên toàn quyền: quản lý role, gói dịch vụ, cấu hình quota, thanh toán và đối soát AuditLog.',
  },
];

const QUICKSORT_CPP = `#include <iostream>
#include <utility>
#include <vector>
using namespace std;
// DevStudy Hub • Sandbox C++ (GCC)
int partition(vector<int>& arr, int low, int high) {
  int pivot = arr[high];
  int i = low - 1;
  for (int j = low; j < high; j++) {
    if (arr[j] < pivot) { i++; swap(arr[i], arr[j]); }
  }
  swap(arr[i + 1], arr[high]);
  return i + 1;
}
void quickSort(vector<int>& arr, int low, int high) {
  if (low < high) {
    int pi = partition(arr, low, high);
    quickSort(arr, low, pi - 1);
    quickSort(arr, pi + 1, high);
  }
}
int main() {
  vector<int> data = {64, 34, 25, 12, 22, 11, 90};
  cout << "[INFO] Test array initialized\\n";
  quickSort(data, 0, (int)data.size() - 1);
  cout << "[RESULT] Sorted array: [";
  for (size_t i = 0; i < data.size(); ++i)
    cout << data[i] << (i + 1 < data.size() ? ", " : "]\\n");
  return 0;
}`;

const seedLanguages = [
  {
    slug: 'cpp',
    name: 'C++ (GCC 9.2 / 13.2)',
    judge0Id: 54,
    monacoLanguage: 'cpp',
    extension: 'cpp',
    isActive: true,
    starterCode: QUICKSORT_CPP,
  },
  {
    slug: 'c',
    name: 'C (GCC 9.2 / 13.2)',
    judge0Id: 50,
    monacoLanguage: 'c',
    extension: 'c',
    isActive: true,
    starterCode: `#include <stdio.h>
// DevStudy Hub • C (GCC)
int main() {
    printf("Hello, DevStudy Hub!\\n");
    return 0;
}`,
  },
  {
    slug: 'python',
    name: 'Python 3',
    judge0Id: 71,
    monacoLanguage: 'python',
    extension: 'py',
    isActive: true,
    starterCode: `# DevStudy Hub • Python 3
def main():
    print("Hello, DevStudy Hub!")

if __name__ == "__main__":
    main()`,
  },
  {
    slug: 'java',
    name: 'Java (OpenJDK)',
    judge0Id: 62,
    monacoLanguage: 'java',
    extension: 'java',
    isActive: false,
    starterCode: `// DevStudy Hub • Java
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, DevStudy Hub!");
    }
}`,
  },
  {
    slug: 'go',
    name: 'Go',
    judge0Id: 60,
    monacoLanguage: 'go',
    extension: 'go',
    isActive: false,
    starterCode: `package main
// DevStudy Hub • Go
import "fmt"

func main() {
    fmt.Println("Hello, DevStudy Hub!")
}`,
  },
];


async function main() {
  console.log('🌱 Seeding database according to DevStudy Hub Workflow & Business Flow...');

  // Clean up ephemeral test accounts left over by integration tests
  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { startsWith: 'quota_test_' } },
        { email: { startsWith: 'quota_code_' } },
        { email: { startsWith: 'playground_free_' } },
        { email: { startsWith: 'practice_p0_' } },
        { email: { startsWith: 'quota_p2_' } },
      ],
    },
  });

  // 1. Seed Users, Profiles & Subscriptions (Workflow §1.2, §5.1, §6.2 & Business Flow §8)
  const userMap = new Map<string, string>();
  const sharedPasswordHash = await argon2.hash('password123');

  for (const user of demoUsers) {
    const passwordHash =
      user.password === 'password123' ? sharedPasswordHash : await argon2.hash(user.password);
    const subStatus = user.subscriptionStatus ?? SubscriptionStatus.ACTIVE;

    const createdUser = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        displayName: user.displayName,
        role: user.role,
        emailVerified: true,
        profile: {
          upsert: {
            create: {
              studentId: user.studentId,
              university: user.university,
              major: user.major,
              bio: user.bio,
            },
            update: {
              studentId: user.studentId,
              university: user.university,
              major: user.major,
              bio: user.bio,
            },
          },
        },
      },
      create: {
        email: user.email,
        passwordHash,
        displayName: user.displayName,
        role: user.role,
        emailVerified: true,
        profile: {
          create: {
            studentId: user.studentId,
            university: user.university,
            major: user.major,
            bio: user.bio,
          },
        },
      },
    });

    userMap.set(user.email, createdUser.id);

    const expiresAt =
      user.plan === PlanTier.PREMIUM && subStatus === SubscriptionStatus.ACTIVE
        ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
        : subStatus === SubscriptionStatus.EXPIRED
        ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        : null;

    await prisma.subscription.upsert({
      where: { userId: createdUser.id },
      update: {
        tier: user.plan,
        status: subStatus,
        expiresAt,
      },
      create: {
        userId: createdUser.id,
        tier: user.plan,
        status: subStatus,
        expiresAt,
      },
    });

    console.log(`✓ Seeded user: ${user.email} (${user.role} · ${user.plan} · ${subStatus})`);
  }

  const studentFreeId = userMap.get('huy.nd@edu.vn')!;
  const studentPremiumId = userMap.get('linh.tt@edu.vn')!;
  const studentExpiredId = userMap.get('trang.lt@edu.vn')!;
  const lecturerFreeId = userMap.get('tuan.tm@hust.edu.vn')!;
  const lecturerPremiumId = userMap.get('bao.tq@hust.edu.vn')!;
  const lecturerGoId = userMap.get('viet.lh@devstudy.edu.vn')!;
  const modId = userMap.get('mod@devstudy.edu.vn')!;
  const adminId = userMap.get('admin@devstudy.edu.vn')!;

  // 2. Seed Programming Languages (Workflow §5.5 & Issue #36)
  const languageMap = new Map<string, string>();
  for (const lang of seedLanguages) {
    const createdLang = await prisma.language.upsert({
      where: { slug: lang.slug },
      update: {
        name: lang.name,
        judge0Id: lang.judge0Id,
        monacoLanguage: lang.monacoLanguage,
        extension: lang.extension,
        starterCode: lang.starterCode,
        isActive: lang.isActive,
      },
      create: lang,
    });
    languageMap.set(lang.slug, createdLang.id);
    console.log(`✓ Seeded language: ${lang.name} (judge0Id=${lang.judge0Id})`);
  }


  // 7. Seed Code Snippets (Workflow §5.5 & Business Flow §4.4)
  // Note: Keep studentFreeId (huy.nd@edu.vn) at 2 lightweight snippets so they remain under the FREE limit of 3 snippets
  const studentPremiumSnippetIds = [
    'snip-linh-c',
    'snip-linh-cpp',
    'snip-linh-python',
  ];

  const seedSnippets = [
    {
      id: 'snip-huy-bst-cpp',
      title: 'sum_two_numbers.cpp',
      languageId: languageMap.get('cpp')!,
      userId: studentFreeId,
      code: `#include <iostream>
int main() {
    int a = 12, b = 8;
    std::cout << "Sum = " << (a + b) << "\\n";
    return 0;
}`,
      isPublic: true,
      lastRunStatus: RunStatus.AC,
    },
    {
      id: 'snip-huy-fib-py',
      title: 'fibonacci_dp.py',
      languageId: languageMap.get('python')!,
      userId: studentFreeId,
      code: `def fib(n: int) -> int:
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a

if __name__ == "__main__":
    print("Fib(10) =", fib(10))`,
      isPublic: false,
      lastRunStatus: RunStatus.AC,
    },
    {
      id: 'snip-linh-c',
      title: 'hello_sum.c',
      languageId: languageMap.get('c')!,
      userId: studentPremiumId,
      code: `#include <stdio.h>
int main() {
    int sum = 0;
    for (int i = 1; i <= 5; i++) {
        sum += i;
    }
    printf("Sum = %d\\n", sum);
    return 0;
}`,
      isPublic: true,
      lastRunStatus: RunStatus.AC,
    },
    {
      id: 'snip-linh-cpp',
      title: 'array_sum.cpp',
      languageId: languageMap.get('cpp')!,
      userId: studentPremiumId,
      code: `#include <iostream>
int main() {
    int arr[] = {1, 2, 3, 4, 5};
    int sum = 0;
    for (int x : arr) {
        sum += x;
    }
    std::cout << "Sum = " << sum << "\\n";
    return 0;
}`,
      isPublic: true,
      lastRunStatus: RunStatus.AC,
    },
    {
      id: 'snip-linh-python',
      title: 'sum_numbers.py',
      languageId: languageMap.get('python')!,
      userId: studentPremiumId,
      code: `nums = [1, 2, 3, 4, 5]
print("Sum =", sum(nums))`,
      isPublic: true,
      lastRunStatus: RunStatus.AC,
    },
    {
      id: 'snip-bao-judge-solution',
      title: 'reference_solution.cpp',
      languageId: languageMap.get('cpp')!,
      userId: lecturerPremiumId,
      code: QUICKSORT_CPP,
      isPublic: false,
      lastRunStatus: RunStatus.AC,
    },
  ];

  // Clean up old random-id snippets for studentFreeId so their count stays deterministic (2 snippets)
  await prisma.codeSnippet.deleteMany({
    where: {
      userId: studentFreeId,
      id: { notIn: ['snip-huy-bst-cpp', 'snip-huy-fib-py'] },
    },
  });

  // Keep studentPremiumId strictly at 1 lightweight snippet per supported language (5 snippets total)
  await prisma.codeSnippet.deleteMany({
    where: {
      userId: studentPremiumId,
      id: { notIn: studentPremiumSnippetIds },
    },
  });

  for (const snip of seedSnippets) {
    await prisma.codeSnippet.upsert({
      where: { id: snip.id },
      update: {
        title: snip.title,
        languageId: snip.languageId,
        code: snip.code,
        isPublic: snip.isPublic,
        lastRunStatus: snip.lastRunStatus,
      },
      create: snip,
    });
  }
  console.log(`✓ Seeded ${seedSnippets.length} code snippets across all 5 languages`);

  // 8. Seed RunLogs (Workflow §5.5 & Admin Stats todayCodeRuns)
  const seedRunLogs = [
    {
      id: 'runlog-seed-1',
      userId: studentFreeId,
      languageId: languageMap.get('cpp')!,
      status: RunStatus.AC,
      timeMs: 42,
      memoryKb: 12480,
      exitCode: 0,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-2',
      userId: studentFreeId,
      languageId: languageMap.get('python')!,
      status: RunStatus.AC,
      timeMs: 65,
      memoryKb: 18240,
      exitCode: 0,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-3',
      userId: studentFreeId,
      languageId: languageMap.get('cpp')!,
      status: RunStatus.CE,
      timeMs: 0,
      memoryKb: 0,
      exitCode: 1,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-4',
      userId: studentPremiumId,
      languageId: languageMap.get('cpp')!,
      status: RunStatus.AC,
      timeMs: 38,
      memoryKb: 14120,
      exitCode: 0,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-5',
      userId: studentPremiumId,
      languageId: languageMap.get('java')!,
      status: RunStatus.AC,
      timeMs: 145,
      memoryKb: 42800,
      exitCode: 0,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-6',
      userId: studentPremiumId,
      languageId: languageMap.get('go')!,
      status: RunStatus.AC,
      timeMs: 28,
      memoryKb: 16400,
      exitCode: 0,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-7',
      userId: studentPremiumId,
      languageId: languageMap.get('c')!,
      status: RunStatus.TLE,
      timeMs: 5000,
      memoryKb: 9600,
      exitCode: 124,
      createdAt: new Date(),
    },
    {
      id: 'runlog-seed-8',
      userId: lecturerPremiumId,
      languageId: languageMap.get('cpp')!,
      status: RunStatus.AC,
      timeMs: 31,
      memoryKb: 11200,
      exitCode: 0,
      createdAt: new Date(),
    },
  ];

  for (const log of seedRunLogs) {
    await prisma.runLog.upsert({
      where: { id: log.id },
      update: {
        status: log.status,
        timeMs: log.timeMs,
        memoryKb: log.memoryKb,
        exitCode: log.exitCode,
        createdAt: log.createdAt,
      },
      create: log,
    });
  }
  console.log(`✓ Seeded ${seedRunLogs.length} sandbox execution logs (RunLogs)`);

  // 9. Seed AuditLogs (Workflow §6.2, §12 & Business Flow §6.1, §6.2, §7.1, §7.2)
  const seedAuditLogs = [
    {
      id: 'audit-seed-1',
      userId: adminId,
      action: 'USER_ROLE_CHANGE',
      resource: 'User',
      resourceId: lecturerFreeId,
      metadata: {
        targetEmail: 'tuan.tm@hust.edu.vn',
        previousRole: 'STUDENT',
        newRole: 'LECTURER',
        note: 'Xác minh giảng viên bộ môn KHMT — ĐH Bách Khoa Hà Nội (Business Flow §7.1)',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'DevStudy-AdminConsole/1.0',
    },
    {
      id: 'audit-seed-2',
      userId: adminId,
      action: 'SUBSCRIPTION_ACTIVATE',
      resource: 'Subscription',
      resourceId: lecturerPremiumId,
      metadata: {
        targetEmail: 'bao.tq@hust.edu.vn',
        previousTier: 'FREE',
        newTier: 'PREMIUM',
        provider: 'VNPAY_WEBHOOK',
        idempotencyKey: 'pay_vnp_20261101_baotq',
        note: 'Kích hoạt gói PREMIUM cho Giảng viên sau khi xác thực chữ ký webhook (Business Flow §7.2)',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'VNPay-Webhook/2.1',
    },
    {
      id: 'audit-seed-3',
      userId: adminId,
      action: 'SUBSCRIPTION_ACTIVATE',
      resource: 'Subscription',
      resourceId: studentPremiumId,
      metadata: {
        targetEmail: 'linh.tt@edu.vn',
        previousTier: 'FREE',
        newTier: 'PREMIUM',
        provider: 'VNPAY_WEBHOOK',
        idempotencyKey: 'pay_vnp_20261105_linhtt',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'VNPay-Webhook/2.1',
    },
    {
      id: 'audit-seed-4',
      userId: modId,
      action: 'RESOURCE_APPROVE',
      resource: 'Resource',
      resourceId: 'res-sql-cheatsheet',
      metadata: {
        previousStatus: 'PENDING',
        newStatus: 'PUBLISHED',
        title: 'Cheat-sheet tối ưu hoá câu lệnh SQL & thiết kế Index B-Tree / Hash Index',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0 (Moderator Review Queue)',
    },
    {
      id: 'audit-seed-5',
      userId: modId,
      action: 'RESOURCE_REJECT',
      resource: 'Resource',
      resourceId: 'res-sec-rejected',
      metadata: {
        previousStatus: 'PENDING',
        newStatus: 'REJECTED',
        title: 'Tài liệu: An toàn thông tin — mã hoá đối xứng & bất đối xứng',
        reason: 'Thiếu thông tin trích dẫn bản quyền tác giả gốc và scan bị mờ ở chương 3–4.',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0 (Moderator Review Queue)',
    },
    {
      id: 'audit-seed-6',
      userId: modId,
      action: 'REPORT_RESOLVE',
      resource: 'Report',
      resourceId: 'rep-seed-resolved-1',
      metadata: {
        targetResourceId: 'res-sec-rejected',
        reason: 'BAN_QUYEN',
        decision: 'Gỡ tài liệu vi phạm bản quyền và chuyển trạng thái REJECTED',
      },
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0 (Moderator Review Queue)',
    },
  ];

  for (const audit of seedAuditLogs) {
    await prisma.auditLog.upsert({
      where: { id: audit.id },
      update: {
        action: audit.action,
        resource: audit.resource,
        resourceId: audit.resourceId,
        metadata: audit.metadata,
      },
      create: audit,
    });
  }
  console.log(`✓ Seeded ${seedAuditLogs.length} audit log records`);


  // Seed Sample Coupons (idempotent upsert)
  const seedCoupons = [
    {
      code: 'DEVSTUDY20',
      discountPercent: 20,
      discountAmount: null,
      maxDiscountAmount: 150000,
      minOrderAmount: 50000,
      maxUses: 500,
      isActive: true,
    },
    {
      code: 'DEVSTUDY50K',
      discountPercent: null,
      discountAmount: 50000,
      maxDiscountAmount: 50000,
      minOrderAmount: 99000,
      maxUses: 500,
      isActive: true,
    },
  ];
  for (const coupon of seedCoupons) {
    await prisma.coupon.upsert({
      where: { code: coupon.code },
      update: {
        discountPercent: coupon.discountPercent,
        discountAmount: coupon.discountAmount,
        maxDiscountAmount: coupon.maxDiscountAmount,
        minOrderAmount: coupon.minOrderAmount,
        maxUses: coupon.maxUses,
        isActive: coupon.isActive,
      },
      create: coupon,
    });
  }
  console.log(`✓ Seeded ${seedCoupons.length} coupons (DEVSTUDY20, DEVSTUDY50K)`);

  // Seed SkillProfiles cho học viên
  const studentLinh = await prisma.user.findUnique({ where: { email: 'linh.tt@edu.vn' } });
  if (studentLinh) {
    const skills = [
      { topic: 'CTDL', accuracy: 85, answered: 40, weak: false },
      { topic: 'OOP', accuracy: 78, answered: 30, weak: false },
      { topic: 'CSDL', accuracy: 55, answered: 25, weak: true },
      { topic: 'HDH', accuracy: 50, answered: 20, weak: true },
      { topic: 'WEB_CLOUD', accuracy: 90, answered: 50, weak: false },
    ];
    for (const sk of skills) {
      await prisma.skillProfile.upsert({
        where: { userId_topic: { userId: studentLinh.id, topic: sk.topic } },
        update: { accuracy: sk.accuracy, answered: sk.answered, weak: sk.weak },
        create: { userId: studentLinh.id, ...sk },
      });
    }
    console.log(`✓ Seeded SkillProfiles for ${studentLinh.email}`);
  }

  // ==========================================
  // Phase 0 - Seed Question Bank & Practice Attempt History
  // ==========================================
  await seedPracticeBankAndHistory(prisma, userMap, adminId);

  console.log('✅ Database seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

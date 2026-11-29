import {
  PrismaClient,
  Role,
  PlanTier,
  SubscriptionStatus,
  ResourceStatus,
  ResourceTopic,
  ResourceType,
  ResourceLevel,
  ResourceSource,
  ReportReason,
  ReportStatus,
  RunStatus,
  CourseStatus,
  CourseLevel,
} from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const demoUsers = [
  {
    email: 'huy.nd@edu.vn',
    password: 'password123',
    displayName: 'Nguyễn Đức Huy',
    role: Role.STUDENT,
    plan: PlanTier.FREE,
    studentId: '20210001',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Khoa học Máy tính',
  },
  {
    email: 'linh.tt@edu.vn',
    password: 'password123',
    displayName: 'Trần Thị Linh',
    role: Role.STUDENT,
    plan: PlanTier.PREMIUM,
    studentId: '20210002',
    university: 'ĐH Công nghệ — ĐHQGHN',
    major: 'Kỹ thuật Phần mềm',
  },
  {
    email: 'tuan.tm@hust.edu.vn',
    password: 'password123',
    displayName: 'TS. Trần Minh Tuấn',
    role: Role.LECTURER,
    plan: PlanTier.FREE,
    studentId: 'GV201501',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Khoa học Máy tính',
  },
  {
    email: 'bao.tq@hust.edu.vn',
    password: 'password123',
    displayName: 'ThS. Tạ Quang Bảo',
    role: Role.LECTURER,
    plan: PlanTier.PREMIUM,
    studentId: 'GV201802',
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Hệ thống Thông tin',
  },
  {
    email: 'mod@devstudy.edu.vn',
    password: 'password123',
    displayName: 'Ban Kiểm Duyệt Nội Dung',
    role: Role.MODERATOR,
    plan: PlanTier.FREE,
    university: 'DevStudy Hub',
    major: 'Kiểm duyệt',
  },
  {
    email: 'admin@devstudy.edu.vn',
    password: 'password123',
    displayName: 'Quản Trị Viên Hệ Thống',
    role: Role.ADMIN,
    plan: PlanTier.PREMIUM,
    university: 'DevStudy Hub',
    major: 'Vận hành hệ thống',
  },
];

const QUICKSORT_CPP = `#include <bits/stdc++.h>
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
    starterCode: QUICKSORT_CPP,
  },
  {
    slug: 'c',
    name: 'C (GCC 9.2 / 13.2)',
    judge0Id: 50,
    monacoLanguage: 'c',
    extension: 'c',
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
    starterCode: `package main
// DevStudy Hub • Go
import "fmt"

func main() {
    fmt.Println("Hello, DevStudy Hub!")
}`,
  },
];

const seedResources = [
  {
    id: 'res-ctdl-120',
    title: 'Đề cương & Ngân hàng 120 bài tập Cấu trúc dữ liệu & Giải thuật có lời giải chi tiết',
    description:
      'Bài tập cây nhị phân, đồ thị (Dijkstra, BFS/DFS), sắp xếp và quy hoạch động kèm test case đối chứng bằng C++/Python.',
    topic: ResourceTopic.CTDL,
    type: ResourceType.EXERCISE,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'C++ / Python',
    authorName: 'Khoa KHMT — ĐHQG',
    authorEmail: 'admin@devstudy.edu.vn',
    sourceType: ResourceSource.OFFICIAL,
    status: ResourceStatus.PUBLISHED,
    downloads: 3400,
    rating: 4.9,
    ratingCount: 310,
    fileSize: 19084083,
    fileSizeLabel: '18.2 MB',
    url: 'https://devstudy.edu.vn/library/ctdl-120-bai-tap.pdf',
    tags: ['DSA', 'C++', 'Giữa kỳ'],
  },
  {
    id: 'res-csdl-exam',
    title: 'Tuyển tập đề thi cuối kỳ Cơ sở dữ liệu & Thiết kế hệ thống (2020–2024)',
    description:
      'Sơ đồ ERD, chuẩn hoá 1NF–BCNF, đại số quan hệ và câu truy vấn SQL lồng phức tạp.',
    topic: ResourceTopic.CSDL,
    type: ResourceType.EXAM,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'SQL',
    authorName: 'Khoa KHMT — ĐHQG',
    authorEmail: 'admin@devstudy.edu.vn',
    sourceType: ResourceSource.OFFICIAL,
    status: ResourceStatus.PUBLISHED,
    downloads: 2800,
    rating: 4.8,
    ratingCount: 185,
    fileSize: 44564480,
    fileSizeLabel: '42.5 MB',
    url: 'https://devstudy.edu.vn/library/csdl-de-thi-2020-2024.pdf',
    tags: ['ERD', 'BCNF', 'SQL'],
  },
  {
    id: 'res-sql-cheatsheet',
    title: 'Cheat-sheet tối ưu hoá câu lệnh SQL & thiết kế Index B-Tree / Hash Index',
    description:
      'Phân tích EXPLAIN ANALYZE, chiến lược đánh chỉ mục cho cột lọc, tránh full table scan và xử lý deadlock.',
    topic: ResourceTopic.CSDL,
    type: ResourceType.CHEATSHEET,
    level: ResourceLevel.ADVANCED,
    format: 'PDF',
    language: 'PostgreSQL',
    authorName: 'Cộng đồng SV CNTT',
    authorEmail: 'huy.nd@edu.vn',
    sourceType: ResourceSource.COMMUNITY,
    status: ResourceStatus.PUBLISHED,
    downloads: 4100,
    rating: 5.0,
    ratingCount: 420,
    fileSize: 5033164,
    fileSizeLabel: '4.8 MB',
    url: 'https://devstudy.edu.vn/library/postgresql-index-cheatsheet.pdf',
    tags: ['PostgreSQL', 'Indexing'],
  },
  {
    id: 'res-oop-java',
    title: 'Slide bài giảng Lập trình hướng đối tượng với Java — Chương 1–8',
    description:
      'Lớp, đối tượng, kế thừa, đa hình, interface, abstract class và design pattern cơ bản.',
    topic: ResourceTopic.OOP,
    type: ResourceType.SLIDE,
    level: ResourceLevel.BEGINNER,
    format: 'PDF',
    language: 'Java',
    authorName: 'TS. Trần Minh Tuấn',
    authorEmail: 'tuan.tm@hust.edu.vn',
    sourceType: ResourceSource.LECTURER,
    status: ResourceStatus.PUBLISHED,
    downloads: 2600,
    rating: 4.7,
    ratingCount: 210,
    fileSize: 13002342,
    fileSizeLabel: '12.4 MB',
    url: 'https://devstudy.edu.vn/library/oop-java-ch1-8.pdf',
    tags: ['Java', 'OOP', 'Slide'],
  },
  {
    id: 'res-hdh-pthreads',
    title: 'Giáo trình Hệ điều hành: Tiến trình, luồng & Đồng bộ hoá (POSIX Threads)',
    description:
      'Quản lý tiến trình, lập lịch CPU, deadlock, bộ nhớ ảo và lập trình đa luồng.',
    topic: ResourceTopic.HDH,
    type: ResourceType.TEXTBOOK,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'C',
    authorName: 'ĐH Bách Khoa',
    authorEmail: 'admin@devstudy.edu.vn',
    sourceType: ResourceSource.OFFICIAL,
    status: ResourceStatus.PUBLISHED,
    downloads: 1900,
    rating: 4.8,
    ratingCount: 150,
    fileSize: 26843545,
    fileSizeLabel: '25.6 MB',
    url: 'https://devstudy.edu.vn/library/hdh-posix-threads.pdf',
    tags: ['HĐH', 'Threads'],
  },
  {
    id: 'res-mang-midterm',
    title: 'Đề thi giữa kỳ Mạng máy tính 2024 + đáp án chi tiết',
    description:
      'Mô hình OSI/TCP-IP, định tuyến, TCP congestion control, DNS và bảo mật mạng.',
    topic: ResourceTopic.MANG,
    type: ResourceType.EXAM,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'Tiếng Việt',
    authorName: 'Khoa CNTT — PTIT',
    authorEmail: 'admin@devstudy.edu.vn',
    sourceType: ResourceSource.OFFICIAL,
    status: ResourceStatus.PUBLISHED,
    downloads: 2200,
    rating: 4.6,
    ratingCount: 132,
    fileSize: 9542041,
    fileSizeLabel: '9.1 MB',
    url: 'https://devstudy.edu.vn/library/mang-may-tinh-gk-2024.pdf',
    tags: ['Mạng', 'Giữa kỳ'],
  },
  {
    id: 'res-python-pending',
    title: 'Bài tập lớn: Xây dựng hệ thống quản lý thư viện bằng Python & SQLite',
    description:
      'Đồ án môn học kèm source code, ERD, test case và hướng dẫn báo cáo chi tiết cho sinh viên năm 2.',
    topic: ResourceTopic.CSDL,
    type: ResourceType.SOURCE,
    level: ResourceLevel.BEGINNER,
    format: 'ZIP',
    language: 'Python',
    authorName: 'Nguyễn Đức Huy',
    authorEmail: 'huy.nd@edu.vn',
    sourceType: ResourceSource.COMMUNITY,
    status: ResourceStatus.PENDING,
    downloads: 0,
    rating: 0,
    ratingCount: 0,
    fileSize: 6606028,
    fileSizeLabel: '6.3 MB',
    url: 'https://devstudy.edu.vn/library/btl-quan-ly-thu-vien-python.zip',
    tags: ['Python', 'Đồ án'],
  },
  {
    id: 'res-git-docker',
    title: 'Cheat-sheet Git & Docker cho sinh viên năm 3',
    description:
      'Lệnh Git thường dùng, Dockerfile mẫu, docker-compose và quy trình CI cơ bản.',
    topic: ResourceTopic.WEB_CLOUD,
    type: ResourceType.CHEATSHEET,
    level: ResourceLevel.BEGINNER,
    format: 'PDF',
    language: 'Bash',
    authorName: 'Cộng đồng SV CNTT',
    authorEmail: 'linh.tt@edu.vn',
    sourceType: ResourceSource.COMMUNITY,
    status: ResourceStatus.PUBLISHED,
    downloads: 3100,
    rating: 4.8,
    ratingCount: 260,
    fileSize: 2202009,
    fileSizeLabel: '2.1 MB',
    url: 'https://devstudy.edu.vn/library/git-docker-cheatsheet.pdf',
    tags: ['Git', 'Docker'],
  },
  {
    id: 'res-ai-sklearn',
    title: 'Giáo trình Trí tuệ nhân tạo: Học máy cơ bản với Python & scikit-learn',
    description:
      'Hồi quy, phân loại, cây quyết định, đánh giá mô hình và bài tập thực hành.',
    topic: ResourceTopic.AI_DS,
    type: ResourceType.TEXTBOOK,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'Python',
    authorName: 'ĐH Công nghệ Thông tin',
    authorEmail: 'bao.tq@hust.edu.vn',
    sourceType: ResourceSource.OFFICIAL,
    status: ResourceStatus.PUBLISHED,
    downloads: 1700,
    rating: 4.7,
    ratingCount: 140,
    fileSize: 32505856,
    fileSizeLabel: '31.0 MB',
    url: 'https://devstudy.edu.vn/library/ai-ml-sklearn.pdf',
    tags: ['AI', 'ML'],
  },
  {
    id: 'res-web-fullstack',
    title: 'Slide: Lập trình Web Fullstack — React, Node.js & PostgreSQL',
    description:
      'Component, hooks, REST API, JWT auth, Prisma và deploy sản phẩm demo.',
    topic: ResourceTopic.WEB_CLOUD,
    type: ResourceType.SLIDE,
    level: ResourceLevel.INTERMEDIATE,
    format: 'PDF',
    language: 'TypeScript',
    authorName: 'ThS. Tạ Quang Bảo',
    authorEmail: 'bao.tq@hust.edu.vn',
    sourceType: ResourceSource.LECTURER,
    status: ResourceStatus.PUBLISHED,
    downloads: 2900,
    rating: 4.9,
    ratingCount: 230,
    fileSize: 16462643,
    fileSizeLabel: '15.7 MB',
    url: 'https://devstudy.edu.vn/library/web-fullstack-react-node.pdf',
    tags: ['React', 'Node.js'],
  },
  {
    id: 'res-sec-rejected',
    title: 'Tài liệu: An toàn thông tin — mã hoá đối xứng & bất đối xứng',
    description: 'AES, RSA, chữ ký số, TLS và các dạng tấn công phổ biến.',
    topic: ResourceTopic.MANG,
    type: ResourceType.TEXTBOOK,
    level: ResourceLevel.ADVANCED,
    format: 'PDF',
    language: 'Tiếng Việt',
    authorName: 'Học viện KTQS',
    authorEmail: 'huy.nd@edu.vn',
    sourceType: ResourceSource.COMMUNITY,
    status: ResourceStatus.REJECTED,
    rejectionReason: 'Thiếu thông tin trích dẫn bản quyền tác giả gốc',
    downloads: 120,
    rating: 3.9,
    ratingCount: 12,
    fileSize: 8808038,
    fileSizeLabel: '8.4 MB',
    url: 'https://devstudy.edu.vn/library/attt-ma-hoa.pdf',
    tags: ['Bảo mật'],
  },
];

function slugifyTag(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'tag';
}

async function main() {
  console.log('🌱 Seeding database...');

  const userMap = new Map<string, string>();

  for (const user of demoUsers) {
    const passwordHash = await argon2.hash(user.password);

    const createdUser = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        passwordHash,
        displayName: user.displayName,
        role: user.role,
        emailVerified: true,
        profile: {
          upsert: {
            create: {
              studentId: user.studentId,
              university: user.university,
              major: user.major,
            },
            update: {
              studentId: user.studentId,
              university: user.university,
              major: user.major,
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
          },
        },
      },
    });

    userMap.set(user.email, createdUser.id);

    await prisma.subscription.upsert({
      where: { userId: createdUser.id },
      update: {
        tier: user.plan,
        status: SubscriptionStatus.ACTIVE,
        expiresAt:
          user.plan === PlanTier.PREMIUM
            ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
            : null,
      },
      create: {
        userId: createdUser.id,
        tier: user.plan,
        status: SubscriptionStatus.ACTIVE,
        expiresAt:
          user.plan === PlanTier.PREMIUM
            ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
            : null,
      },
    });

    console.log(`✓ Seeded user: ${user.email} (${user.role} - ${user.plan})`);
  }

  // Seed Programming Languages (Issue #36)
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
        isActive: true,
      },
      create: lang,
    });
    languageMap.set(lang.slug, createdLang.id);
    console.log(`✓ Seeded language: ${lang.name} (judge0Id=${lang.judge0Id})`);
  }

  // Seed Sample Resources (Issue #34)
  for (const item of seedResources) {
    const authorId = userMap.get(item.authorEmail) ?? userMap.get('admin@devstudy.edu.vn')!;
    const resource = await prisma.resource.upsert({
      where: { id: item.id },
      update: {
        title: item.title,
        description: item.description,
        topic: item.topic,
        type: item.type,
        level: item.level,
        format: item.format,
        language: item.language,
        sourceType: item.sourceType,
        status: item.status,
        rejectionReason: item.rejectionReason ?? null,
        fileSize: item.fileSize,
        fileSizeLabel: item.fileSizeLabel,
        url: item.url,
        authorName: item.authorName,
      },
      create: {
        id: item.id,
        title: item.title,
        description: item.description,
        topic: item.topic,
        type: item.type,
        level: item.level,
        format: item.format,
        language: item.language,
        sourceType: item.sourceType,
        status: item.status,
        rejectionReason: item.rejectionReason ?? null,
        downloads: item.downloads,
        rating: item.rating,
        ratingCount: item.ratingCount,
        fileSize: item.fileSize,
        fileSizeLabel: item.fileSizeLabel,
        url: item.url,
        authorName: item.authorName,
        authorId,
      },
    });

    for (const tagName of item.tags) {
      const slug = slugifyTag(tagName);
      const tag = await prisma.tag.upsert({
        where: { slug },
        update: { name: tagName },
        create: { name: tagName, slug },
      });
      await prisma.resourceTag.upsert({
        where: { resourceId_tagId: { resourceId: resource.id, tagId: tag.id } },
        update: {},
        create: { resourceId: resource.id, tagId: tag.id },
      });
    }
  }
  console.log(`✓ Seeded ${seedResources.length} learning resources`);

  // Seed Sample Review & Report
  const studentId = userMap.get('huy.nd@edu.vn')!;
  const lecturerId = userMap.get('tuan.tm@hust.edu.vn')!;

  const existingReviews = await prisma.resourceReview.count({
    where: { resourceId: 'res-ctdl-120' },
  });
  if (existingReviews === 0) {
    const parent = await prisma.resourceReview.create({
      data: {
        resourceId: 'res-ctdl-120',
        userId: studentId,
        rating: 5,
        content: 'Tài liệu cực kỳ chi tiết, phần đồ thị Dijkstra và quy hoạch động có test case rất rõ ràng!',
      },
    });
    await prisma.resourceReview.create({
      data: {
        resourceId: 'res-ctdl-120',
        userId: lecturerId,
        parentId: parent.id,
        content: 'Cảm ơn em đã đánh giá, thầy sẽ bổ sung thêm phần Segment Tree trong bản cập nhật tới.',
      },
    });
  }

  const existingReports = await prisma.report.count({
    where: { resourceId: 'res-git-docker' },
  });
  if (existingReports === 0) {
    await prisma.report.create({
      data: {
        resourceId: 'res-git-docker',
        reporterId: lecturerId,
        reason: ReportReason.SAI_LECH,
        detail: 'Một số lệnh docker-compose v1 đã cũ, cần cập nhật sang cú pháp docker compose v2.',
        status: ReportStatus.OPEN,
      },
    });
  }

  // Seed Sample Code Snippets for student
  const existingSnippets = await prisma.codeSnippet.count({
    where: { userId: studentId },
  });
  if (existingSnippets === 0) {
    await prisma.codeSnippet.createMany({
      data: [
        {
          title: 'binary_search_tree.cpp',
          languageId: languageMap.get('cpp')!,
          userId: studentId,
          code: `#include <bits/stdc++.h>
using namespace std;
struct Node { int val; Node *l, *r; };
Node* insert(Node* root, int v) {
  if (!root) return new Node{v, nullptr, nullptr};
  if (v < root->val) root->l = insert(root->l, v);
  else root->r = insert(root->r, v);
  return root;
}
int main() { cout << "BST OK\\n"; }`,
          isPublic: true,
          lastRunStatus: RunStatus.AC,
        },
        {
          title: 'hello_python.py',
          languageId: languageMap.get('python')!,
          userId: studentId,
          code: `def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a

print("Fib(10) =", fib(10))`,
          isPublic: false,
          lastRunStatus: RunStatus.AC,
        },
      ],
    });
    console.log('✓ Seeded sample code snippets');
  }

  // ==========================================
  // Seed Sample Courses, Sections, Lessons, Coupons & Enrollments (Epic #53)
  // Synchronized with apps/web/src/lib/seed/courses.ts (c1..c9) + PENDING course
  // ==========================================
  const lecturerBaoId = userMap.get('bao.tq@hust.edu.vn') ?? lecturerId;

  const seedCourses = [
    {
      id: 'c1',
      slug: 'lap-trinh-web-fullstack-react-nodejs-postgresql',
      title: 'Lập trình Web Fullstack với React, Node.js & PostgreSQL',
      description:
        'Xây dựng ứng dụng web hoàn chỉnh: React + TypeScript, REST API với Express, JWT auth, Prisma và deploy lên Vercel/AWS.',
      category: 'Frontend & Fullstack',
      price: 490000,
      originalPrice: 1250000,
      level: CourseLevel.INTERMEDIATE,
      status: CourseStatus.PUBLISHED,
      hours: 42,
      labsCount: 35,
      rating: 4.9,
      ratingCount: 1248,
      studentsCount: 4820,
      tags: ['React', 'Node.js', 'PostgreSQL'],
      instructorName: 'ThS. Trần Anh Tuấn',
      instructorRole: 'Senior Principal Architect',
      instructorId: lecturerBaoId,
      sections: [
        {
          id: 'c1-s1',
          title: 'Nền tảng React & TypeScript',
          lessons: [
            { id: 'c1-s1-l1', title: 'Component & Props', durationMin: 25, isFreePreview: true, contentMarkdown: '### Component & Props\nXây dựng Functional Component chuẩn TypeScript và tối ưu render trong React 18.' },
            { id: 'c1-s1-l2', title: 'Hooks chuyên sâu', durationMin: 32, isFreePreview: true, contentMarkdown: '### Hooks chuyên sâu\nLàm chủ useEffect, useMemo, useCallback và xây dựng Custom Hooks.' },
            { id: 'c1-s1-l3', title: 'State management', durationMin: 28, isFreePreview: true, contentMarkdown: '### State Management\nKết hợp TanStack Query cho server state và Context API.' },
          ],
        },
        {
          id: 'c1-s2',
          title: 'Backend với Node.js & Express',
          lessons: [
            { id: 'c1-s2-l1', title: 'REST API design', durationMin: 30, isFreePreview: false, contentMarkdown: '### REST API Design\nKiến trúc phân tầng Route -> Controller -> Service kèm Zod validation.' },
            { id: 'c1-s2-l2', title: 'JWT & Refresh Token Rotation', durationMin: 35, isFreePreview: false, contentMarkdown: '### JWT & Rotation\nAccess Token in-memory, HttpOnly Cookie và phát hiện reuse token.' },
            { id: 'c1-s2-l3', title: 'Prisma & PostgreSQL', durationMin: 40, isFreePreview: false, contentMarkdown: '### Prisma & PostgreSQL\nThiết kế ERD, transaction nguyên tử và chỉ mục tối ưu.' },
          ],
        },
        {
          id: 'c1-s3',
          title: 'Deploy & vận hành',
          lessons: [
            { id: 'c1-s3-l1', title: 'Docker hoá ứng dụng', durationMin: 30, isFreePreview: false, contentMarkdown: '### Docker\nMulti-stage build và docker-compose cho môi trường production.' },
            { id: 'c1-s3-l2', title: 'CI/CD với GitHub Actions', durationMin: 28, isFreePreview: false, contentMarkdown: '### CI/CD\nTự động chạy test, type-check, migrate và deploy.' },
          ],
        },
      ],
    },
    {
      id: 'c2',
      slug: 'chinh-phuc-dsa-nang-cao-luyen-thi-icpc',
      title: 'Chinh phục DSA nâng cao & luyện thi ICPC / Big Tech',
      description:
        '150 bài LeetCode Hard, đồ thị, quy hoạch động, segment tree và chiến thuật thi đấu ICPC.',
      category: 'Thuật toán & ICPC',
      price: 349000,
      originalPrice: 850000,
      level: CourseLevel.ADVANCED,
      status: CourseStatus.PUBLISHED,
      hours: 48,
      labsCount: 150,
      rating: 4.98,
      ratingCount: 2400,
      studentsCount: 6100,
      tags: ['C++', 'DSA', 'ICPC'],
      instructorName: 'Lê Bảo Long',
      instructorRole: 'ACM-ICPC Asia Finalist',
      instructorId: lecturerId,
      sections: [
        {
          id: 'c2-s1',
          title: 'Đồ thị nâng cao',
          lessons: [
            { id: 'c2-s1-l1', title: 'Dijkstra & Floyd', durationMin: 30, isFreePreview: true, contentMarkdown: '### Đường đi ngắn nhất\nTriển khai Priority Queue O((V+E) log V) trong C++.' },
            { id: 'c2-s1-l2', title: 'MST: Kruskal & Prim', durationMin: 28, isFreePreview: true, contentMarkdown: '### Cây khung nhỏ nhất\nDisjoint Set Union với Path Compression & Union by Rank.' },
          ],
        },
        {
          id: 'c2-s2',
          title: 'Quy hoạch động',
          lessons: [
            { id: 'c2-s2-l1', title: 'DP trên cây', durationMin: 35, isFreePreview: false, contentMarkdown: '### Tree DP\nKỹ thuật Rerooting và tính toán đường kính cây.' },
            { id: 'c2-s2-l2', title: 'DP bitmask', durationMin: 40, isFreePreview: false, contentMarkdown: '### Bitmask DP\nBài toán TSP và tối ưu trạng thái tập con.' },
          ],
        },
      ],
    },
    {
      id: 'c3',
      slug: 'kien-truc-microservices-golang-grpc-kafka',
      title: 'Kiến trúc Microservices với Go, gRPC và Kafka',
      description:
        'Thiết kế hệ thống phân tán: gRPC services, event-driven với Kafka, Saga pattern, Kubernetes và Prometheus/Grafana.',
      category: 'Backend & Microservices',
      price: 299000,
      originalPrice: 750000,
      level: CourseLevel.ADVANCED,
      status: CourseStatus.PUBLISHED,
      hours: 38,
      labsCount: 45,
      rating: 4.9,
      ratingCount: 1200,
      studentsCount: 2300,
      tags: ['Go', 'gRPC', 'Kafka'],
      instructorName: 'KTS. Lê Hoàng Việt',
      instructorRole: 'Principal Solutions Architect',
      instructorId: lecturerBaoId,
      sections: [
        {
          id: 'c3-s1',
          title: 'Nền tảng Microservices',
          lessons: [
            { id: 'c3-s1-l1', title: 'Chia bounded context', durationMin: 30, isFreePreview: true, contentMarkdown: '### Bounded Context\nPhân tách miền nghiệp vụ theo Domain-Driven Design.' },
            { id: 'c3-s1-l2', title: 'gRPC & Protobuf', durationMin: 35, isFreePreview: false, contentMarkdown: '### gRPC\nĐịnh nghĩa contract .proto và giao tiếp hiệu năng cao.' },
          ],
        },
        {
          id: 'c3-s2',
          title: 'Event-driven & Saga',
          lessons: [
            { id: 'c3-s2-l1', title: 'Kafka producer/consumer', durationMin: 32, isFreePreview: false, contentMarkdown: '### Apache Kafka\nĐảm bảo delivery và xử lý idempotent consumer.' },
            { id: 'c3-s2-l2', title: 'Saga pattern', durationMin: 38, isFreePreview: false, contentMarkdown: '### Saga & Outbox\nQuản lý giao dịch phân tán và compensating transaction.' },
          ],
        },
      ],
    },
    {
      id: 'c4',
      slug: 'fullstack-web-hien-dai-nextjs-15-typescript',
      title: 'Fullstack Web hiện đại với Next.js 15, TypeScript & PostgreSQL',
      description:
        'App Router, Server Components, Prisma, auth và deploy — 2 đồ án lớn thực chiến.',
      category: 'Frontend & Fullstack',
      price: 279000,
      originalPrice: 650000,
      level: CourseLevel.INTERMEDIATE,
      status: CourseStatus.PUBLISHED,
      hours: 32,
      labsCount: 20,
      rating: 4.88,
      ratingCount: 980,
      studentsCount: 3100,
      tags: ['Next.js', 'TypeScript'],
      instructorName: 'Đặng Nhật Minh',
      instructorRole: 'Lead Frontend Engineer',
      instructorId: lecturerBaoId,
      sections: [
        {
          id: 'c4-s1',
          title: 'Next.js App Router',
          lessons: [
            { id: 'c4-s1-l1', title: 'Routing & Layout', durationMin: 25, isFreePreview: true, contentMarkdown: '### App Router\nNested layouts, loading states và error boundaries.' },
            { id: 'c4-s1-l2', title: 'Server Components', durationMin: 30, isFreePreview: false, contentMarkdown: '### RSC\nStreaming SSR và tối ưu bundle size.' },
          ],
        },
        {
          id: 'c4-s2',
          title: 'Data & Auth',
          lessons: [
            { id: 'c4-s2-l1', title: 'Prisma ORM', durationMin: 32, isFreePreview: false, contentMarkdown: '### Prisma ORM\nTruy vấn dữ liệu an toàn kiểu trong Server Actions.' },
            { id: 'c4-s2-l2', title: 'Auth & bảo mật', durationMin: 28, isFreePreview: false, contentMarkdown: '### Bảo mật Next.js\nCSRF protection, session cookies và RBAC.' },
          ],
        },
      ],
    },
    {
      id: 'c5',
      slug: 'devops-thuc-chien-docker-k8s-cicd-aws',
      title: 'DevOps thực chiến: Docker, K8s, CI/CD Pipeline & AWS',
      description:
        '25 bài lab hạ tầng: container, Kubernetes, Terraform, AWS IAM và pipeline tự động.',
      category: 'DevOps & Cloud',
      price: 399000,
      originalPrice: 920000,
      level: CourseLevel.ADVANCED,
      status: CourseStatus.PUBLISHED,
      hours: 40,
      labsCount: 25,
      rating: 4.94,
      ratingCount: 1500,
      studentsCount: 2700,
      tags: ['Docker', 'K8s', 'AWS'],
      instructorName: 'Vũ Kiên Cường',
      instructorRole: 'DevOps Lead',
      instructorId: lecturerBaoId,
      sections: [
        {
          id: 'c5-s1',
          title: 'Container & Docker',
          lessons: [
            { id: 'c5-s1-l1', title: 'Dockerfile tối ưu', durationMin: 28, isFreePreview: true, contentMarkdown: '### Multi-stage Dockerfile\nTối ưu layer caching và giảm dung lượng image.' },
            { id: 'c5-s1-l2', title: 'docker-compose', durationMin: 25, isFreePreview: false, contentMarkdown: '### Docker Compose\nHealthcheck, volumes và mạng nội bộ giữa services.' },
          ],
        },
        {
          id: 'c5-s2',
          title: 'Kubernetes & Cloud',
          lessons: [
            { id: 'c5-s2-l1', title: 'K8s cơ bản', durationMin: 35, isFreePreview: false, contentMarkdown: '### Kubernetes\nPod, Deployment, Service và Ingress.' },
            { id: 'c5-s2-l2', title: 'Terraform & IAM', durationMin: 30, isFreePreview: false, contentMarkdown: '### Infrastructure as Code\nQuản lý hạ tầng AWS bằng Terraform.' },
          ],
        },
      ],
    },
    {
      id: 'c6',
      slug: 'tri-tue-nhan-tao-pytorch-va-llms',
      title: 'Trí tuệ nhân tạo với PyTorch & LLMs',
      description:
        'Mạng nơ-ron, fine-tuning mô hình ngôn ngữ, RAG và triển khai ứng dụng AI.',
      category: 'Data Science & AI',
      price: 459000,
      originalPrice: 990000,
      level: CourseLevel.ADVANCED,
      status: CourseStatus.PUBLISHED,
      hours: 35,
      labsCount: 18,
      rating: 4.91,
      ratingCount: 1100,
      studentsCount: 1900,
      tags: ['PyTorch', 'LLM'],
      instructorName: 'TS. Phạm Thu Hà',
      instructorRole: 'AI Researcher',
      instructorId: lecturerId,
      sections: [
        {
          id: 'c6-s1',
          title: 'Nền tảng học sâu',
          lessons: [
            { id: 'c6-s1-l1', title: 'PyTorch cơ bản', durationMin: 30, isFreePreview: true, contentMarkdown: '### PyTorch\nTensor operations, Autograd và nn.Module.' },
            { id: 'c6-s1-l2', title: 'Huấn luyện mô hình', durationMin: 35, isFreePreview: false, contentMarkdown: '### Training Loop\nLoss function, Optimizer và Regularization.' },
          ],
        },
        {
          id: 'c6-s2',
          title: 'LLM & RAG',
          lessons: [
            { id: 'c6-s2-l1', title: 'Prompt engineering', durationMin: 28, isFreePreview: false, contentMarkdown: '### Prompt Engineering\nStructured JSON output và đánh giá chất lượng.' },
            { id: 'c6-s2-l2', title: 'RAG pipeline', durationMin: 32, isFreePreview: false, contentMarkdown: '### RAG\nChunking, Embedding và Vector Retrieval.' },
          ],
        },
      ],
    },
    {
      id: 'c7',
      slug: 'co-so-du-lieu-quan-he-sql-toi-uu',
      title: 'Cơ sở dữ liệu quan hệ & SQL từ cơ bản đến tối ưu',
      description:
        'Thiết kế ERD, chuẩn hoá, transaction, index và tối ưu truy vấn với PostgreSQL.',
      category: 'Data Science & AI',
      price: 199000,
      originalPrice: 450000,
      level: CourseLevel.BEGINNER,
      status: CourseStatus.PUBLISHED,
      hours: 24,
      labsCount: 12,
      rating: 4.85,
      ratingCount: 870,
      studentsCount: 5400,
      tags: ['SQL', 'PostgreSQL'],
      instructorName: 'TS. Nguyễn Văn An',
      instructorRole: 'Giảng viên CSDL',
      instructorId: lecturerId,
      sections: [
        {
          id: 'c7-s1',
          title: 'Mô hình quan hệ',
          lessons: [
            { id: 'c7-s1-l1', title: 'ERD & chuẩn hoá', durationMin: 28, isFreePreview: true, contentMarkdown: '### Chuẩn hoá CSDL\nThiết kế lược đồ quan hệ chuẩn 1NF, 2NF, 3NF và BCNF.' },
            { id: 'c7-s1-l2', title: 'SQL cơ bản', durationMin: 30, isFreePreview: true, contentMarkdown: '### SQL Cơ bản\nJOIN, GROUP BY, CTE và Window Functions.' },
          ],
        },
        {
          id: 'c7-s2',
          title: 'Tối ưu & Transaction',
          lessons: [
            { id: 'c7-s2-l1', title: 'Index & EXPLAIN', durationMin: 32, isFreePreview: false, contentMarkdown: '### Index B-Tree\nĐọc kế hoạch thực thi với EXPLAIN ANALYZE.' },
            { id: 'c7-s2-l2', title: 'Transaction & Isolation', durationMin: 30, isFreePreview: false, contentMarkdown: '### ACID & Isolation\nRead Committed, Repeatable Read, Serializable và tránh Deadlock.' },
          ],
        },
      ],
    },
    {
      id: 'c8',
      slug: 'he-dieu-hanh-lap-trinh-song-song-posix-threads',
      title: 'Hệ điều hành & lập trình song song đa luồng (POSIX Threads)',
      description:
        'Tiến trình, luồng, đồng bộ hoá, deadlock và lập trình đa luồng thực chiến.',
      category: 'Thuật toán & ICPC',
      price: 249000,
      originalPrice: 600000,
      level: CourseLevel.INTERMEDIATE,
      status: CourseStatus.PUBLISHED,
      hours: 28,
      labsCount: 14,
      rating: 4.87,
      ratingCount: 640,
      studentsCount: 2100,
      tags: ['C', 'POSIX'],
      instructorName: 'TS. Trần Minh Tuấn',
      instructorRole: 'Giảng viên Hệ điều hành',
      instructorId: lecturerId,
      sections: [
        {
          id: 'c8-s1',
          title: 'Tiến trình & luồng',
          lessons: [
            { id: 'c8-s1-l1', title: 'Quản lý tiến trình', durationMin: 30, isFreePreview: true, contentMarkdown: '### Tiến trình\nfork(), exec(), wait() và lập lịch CPU.' },
            { id: 'c8-s1-l2', title: 'POSIX Threads', durationMin: 32, isFreePreview: false, contentMarkdown: '### Pthreads\npthread_create, pthread_join và chia sẻ bộ nhớ.' },
          ],
        },
        {
          id: 'c8-s2',
          title: 'Đồng bộ hoá',
          lessons: [
            { id: 'c8-s2-l1', title: 'Mutex & Semaphore', durationMin: 30, isFreePreview: false, contentMarkdown: '### Đồng bộ hoá\nGiải quyết bài toán Producer-Consumer.' },
            { id: 'c8-s2-l2', title: 'Deadlock', durationMin: 28, isFreePreview: false, contentMarkdown: '### Deadlock\nĐiều kiện Coffman và thuật toán Banker.' },
          ],
        },
      ],
    },
    {
      id: 'c9',
      slug: 'lap-trinh-huong-doi-tuong-java-design-pattern',
      title: 'Lập trình hướng đối tượng với Java & Design Pattern',
      description:
        'OOP chuyên sâu: SOLID, các pattern thông dụng và xây dựng dự án Java hoàn chỉnh.',
      category: 'Frontend & Fullstack',
      price: 229000,
      originalPrice: 550000,
      level: CourseLevel.BEGINNER,
      status: CourseStatus.PUBLISHED,
      hours: 30,
      labsCount: 16,
      rating: 4.82,
      ratingCount: 760,
      studentsCount: 3900,
      tags: ['Java', 'OOP'],
      instructorName: 'ThS. Lê Thị Mai',
      instructorRole: 'Giảng viên OOP',
      instructorId: lecturerId,
      sections: [
        {
          id: 'c9-s1',
          title: 'OOP cốt lõi',
          lessons: [
            { id: 'c9-s1-l1', title: 'Lớp & đối tượng', durationMin: 25, isFreePreview: true, contentMarkdown: '### Lớp & Đối tượng\nTính đóng gói, constructor và access modifiers.' },
            { id: 'c9-s1-l2', title: 'Kế thừa & đa hình', durationMin: 30, isFreePreview: true, contentMarkdown: '### Kế thừa & Đa hình\nAbstract class, Interface và nguyên lý SOLID.' },
          ],
        },
        {
          id: 'c9-s2',
          title: 'Design Pattern',
          lessons: [
            { id: 'c9-s2-l1', title: 'Factory & Singleton', durationMin: 28, isFreePreview: false, contentMarkdown: '### Creational Patterns\nÁp dụng Factory Method và Thread-safe Singleton.' },
            { id: 'c9-s2-l2', title: 'Observer & Strategy', durationMin: 30, isFreePreview: false, contentMarkdown: '### Behavioral Patterns\nGiảm coupling với Observer và Strategy Pattern.' },
          ],
        },
      ],
    },
    {
      id: 'c-pending-1',
      slug: 'an-toan-ung-dung-web-owasp-top-10',
      title: 'An toàn ứng dụng Web thực chiến (OWASP Top 10 & Pentest)',
      description:
        'Thực hành phòng chống SQL Injection, XSS, CSRF, SSRF, Broken Access Control và thiết kế kiểm thử bảo mật tự động.',
      category: 'Backend & Microservices',
      price: 299000,
      originalPrice: 600000,
      level: CourseLevel.INTERMEDIATE,
      status: CourseStatus.PENDING,
      hours: 20,
      labsCount: 15,
      rating: 0,
      ratingCount: 0,
      studentsCount: 0,
      tags: ['Security', 'OWASP', 'Web'],
      instructorName: 'TS. Trần Minh Tuấn',
      instructorRole: 'Giảng viên An toàn thông tin',
      instructorId: lecturerId,
      sections: [
        {
          id: 'cp1-s1',
          title: 'Các lỗ hổng phổ biến nhất',
          lessons: [
            { id: 'cp1-s1-l1', title: 'Phòng chống Injection & Broken Access Control', durationMin: 25, isFreePreview: true, contentMarkdown: '### OWASP Top 10\nBảo vệ REST API với Parameterized Query và RBAC backend.' },
          ],
        },
      ],
    },
  ];

  for (const item of seedCourses) {
    // Guard against slug collision if an old record has the same slug with a different id
    const slugConflict = await prisma.course.findUnique({
      where: { slug: item.slug },
      select: { id: true },
    });
    if (slugConflict && slugConflict.id !== item.id) {
      await prisma.course.update({
        where: { id: slugConflict.id },
        data: { slug: `${item.slug}-legacy-${slugConflict.id.slice(-4)}` },
      });
    }

    await prisma.course.upsert({
      where: { id: item.id },
      update: {
        slug: item.slug,
        title: item.title,
        description: item.description,
        category: item.category,
        price: item.price,
        originalPrice: item.originalPrice,
        level: item.level,
        status: item.status,
        hours: item.hours,
        labsCount: item.labsCount,
        tags: item.tags,
        instructorName: item.instructorName,
        instructorRole: item.instructorRole,
        instructorId: item.instructorId,
      },
      create: {
        id: item.id,
        slug: item.slug,
        title: item.title,
        description: item.description,
        category: item.category,
        price: item.price,
        originalPrice: item.originalPrice,
        level: item.level,
        status: item.status,
        hours: item.hours,
        labsCount: item.labsCount,
        rating: item.rating,
        ratingCount: item.ratingCount,
        studentsCount: item.studentsCount,
        tags: item.tags,
        instructorName: item.instructorName,
        instructorRole: item.instructorRole,
        instructorId: item.instructorId,
      },
    });

    for (let sIdx = 0; sIdx < item.sections.length; sIdx++) {
      const sec = item.sections[sIdx];
      await prisma.section.upsert({
        where: { id: sec.id },
        update: { title: sec.title, orderIndex: sIdx + 1 },
        create: {
          id: sec.id,
          courseId: item.id,
          title: sec.title,
          orderIndex: sIdx + 1,
        },
      });

      for (let lIdx = 0; lIdx < sec.lessons.length; lIdx++) {
        const les = sec.lessons[lIdx];
        await prisma.lesson.upsert({
          where: { id: les.id },
          update: {
            title: les.title,
            durationMin: les.durationMin,
            orderIndex: lIdx + 1,
            isFreePreview: les.isFreePreview,
            contentMarkdown: les.contentMarkdown,
          },
          create: {
            id: les.id,
            sectionId: sec.id,
            title: les.title,
            durationMin: les.durationMin,
            orderIndex: lIdx + 1,
            isFreePreview: les.isFreePreview,
            contentMarkdown: les.contentMarkdown,
          },
        });
      }
    }
  }
  console.log(`✓ Seeded ${seedCourses.length} courses with sections & lessons`);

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

  // Seed Sample Enrollments & Certificate for huy.nd@edu.vn (idempotent)
  const c1Enrollment = await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentId, courseId: 'c1' } },
    update: {},
    create: {
      userId: studentId,
      courseId: 'c1',
      progress: 25,
      completedLessons: 2,
      totalLessons: 8,
      certificateIssued: false,
    },
  });
  await prisma.lessonProgress.createMany({
    data: [
      { enrollmentId: c1Enrollment.id, userId: studentId, courseId: 'c1', lessonId: 'c1-s1-l1' },
      { enrollmentId: c1Enrollment.id, userId: studentId, courseId: 'c1', lessonId: 'c1-s1-l2' },
    ],
    skipDuplicates: true,
  });

  const c7Enrollment = await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentId, courseId: 'c7' } },
    update: {},
    create: {
      userId: studentId,
      courseId: 'c7',
      progress: 100,
      completedLessons: 4,
      totalLessons: 4,
      certificateIssued: true,
      completedAt: new Date(),
    },
  });
  await prisma.lessonProgress.createMany({
    data: [
      { enrollmentId: c7Enrollment.id, userId: studentId, courseId: 'c7', lessonId: 'c7-s1-l1' },
      { enrollmentId: c7Enrollment.id, userId: studentId, courseId: 'c7', lessonId: 'c7-s1-l2' },
      { enrollmentId: c7Enrollment.id, userId: studentId, courseId: 'c7', lessonId: 'c7-s2-l1' },
      { enrollmentId: c7Enrollment.id, userId: studentId, courseId: 'c7', lessonId: 'c7-s2-l2' },
    ],
    skipDuplicates: true,
  });
  const certCode = 'CERT-2026-CSDL-HUYND';
  await prisma.certificate.upsert({
    where: { userId_courseId: { userId: studentId, courseId: 'c7' } },
    update: {},
    create: {
      code: certCode,
      userId: studentId,
      courseId: 'c7',
      recipientName: 'Nguyễn Đức Huy',
      courseTitle: 'Cơ sở dữ liệu quan hệ & SQL từ cơ bản đến tối ưu',
      instructorName: 'TS. Nguyễn Văn An',
    },
  });
  console.log('✓ Seeded sample enrollments & certificate for huy.nd@edu.vn');

  // Seed Sample Course Ratings (idempotent upsert)
  const studentProId = userMap.get('linh.tt@edu.vn');
  const sampleCourseRatings = [
    {
      courseId: 'c1',
      userId: studentId,
      rating: 5,
      comment:
        'Khoá học thực chiến rất chi tiết, phần Express + Prisma và JWT Refresh Token Rotation giải thích cực kỳ dễ hiểu!',
    },
    ...(studentProId
      ? [
        {
          courseId: 'c1',
          userId: studentProId,
          rating: 5,
          comment: 'Đề cương bám sát dự án thực tế, bài tập Sandbox và Docker deploy rất hữu ích.',
        },
      ]
      : []),
    {
      courseId: 'c7',
      userId: studentId,
      rating: 5,
      comment: 'Phần EXPLAIN ANALYZE, B-Tree Index và Transaction Isolation giúp mình ôn thi CSDL cực chắc.',
    },
  ];

  for (const rev of sampleCourseRatings) {
    await prisma.courseRating.upsert({
      where: { courseId_userId: { courseId: rev.courseId, userId: rev.userId } },
      update: { rating: rev.rating, comment: rev.comment },
      create: rev,
    });
  }
  console.log(`✓ Seeded ${sampleCourseRatings.length} sample course ratings`);

  console.log('✅ Seeding completed!');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('❌ Seeding failed:', e);
    await prisma.$disconnect();
    throw e;
  });

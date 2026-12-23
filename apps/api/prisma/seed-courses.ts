import { CourseLevel, CourseStatus, type PrismaClient } from '@prisma/client';

function mapSeedCourseLevel(level: string): CourseLevel {
  if (level === 'Cơ bản' || level === 'BEGINNER') return CourseLevel.BEGINNER;
  if (level === 'Nâng cao' || level === 'ADVANCED') return CourseLevel.ADVANCED;
  return CourseLevel.INTERMEDIATE;
}

interface SeedLessonInput {
  id: string;
  title: string;
  durationMin: number;
  free: boolean;
  order: number;
}

interface SeedSectionInput {
  id: string;
  title: string;
  order: number;
  lessons: SeedLessonInput[];
}

interface SeedCourseInput {
  id: string;
  slug: string;
  title: string;
  description: string;
  instructor: string;
  instructorRole: string;
  category: string;
  price: number;
  originalPrice: number;
  rating: number;
  ratingCount: number;
  students: number;
  hours: number;
  lessonsCount: number;
  labs: number;
  level: string;
  tags: string[];
  certificate: boolean;
  sections: SeedSectionInput[];
}

const sec = (
  id: string,
  title: string,
  order: number,
  lessons: [string, number, boolean?][]
): SeedSectionInput => ({
  id,
  title,
  order,
  lessons: lessons.map(([lessonTitle, durationMin, free], idx) => ({
    id: `${id}-l${idx + 1}`,
    title: lessonTitle,
    durationMin,
    free: Boolean(free),
    order: idx + 1,
  })),
});

export const SEED_COURSES_DATA: SeedCourseInput[] = [
  {
    id: 'c1',
    slug: 'fullstack-web-react-nodejs-postgresql',
    title: 'Lập trình Web Fullstack với React, Node.js, Express 5 & PostgreSQL',
    description:
      'Xây dựng nền tảng web hoàn chỉnh theo kiến trúc Monorepo: React 19 + TypeScript, TanStack Query, REST API với Express 5, xác thực JWT + Refresh Token Rotation, Prisma ORM, Redis cache/quota và deploy Docker.',
    instructor: 'ThS. Tạ Quang Bảo',
    instructorRole: 'Giảng viên Hệ thống Thông tin · HUST',
    category: 'Frontend & Fullstack',
    price: 490000,
    originalPrice: 1250000,
    rating: 4.9,
    ratingCount: 1248,
    students: 4820,
    hours: 42,
    lessonsCount: 12,
    labs: 35,
    level: 'Trung cấp',
    tags: ['React', 'Node.js', 'Express 5', 'PostgreSQL', 'Prisma'],
    certificate: true,
    sections: [
      sec('c1-s1', 'Chương 1: Kiến trúc Monorepo, React & TypeScript', 1, [
        ['[Video] Thiết lập Monorepo & chia sẻ Zod Schema giữa FE/BE', 25, true],
        ['[Video] Component Architecture, Custom Hooks & React Hook Form', 32, true],
        ['[Bài đọc & Quiz] Quản lý Server State với TanStack Query & StaleTime', 28, true],
      ]),
      sec('c1-s2', 'Chương 2: Backend REST API với Node.js & Express 5', 2, [
        ['[Video] Thiết kế RESTful API chuẩn & Middleware Pipeline', 30],
        ['[Lab Code] Xác thực JWT Access Token & Refresh Token Rotation (httpOnly Cookie)', 45],
        ['[Video] Phân quyền đa tầng RBAC + Plan Tier + Quota Redis', 35],
      ]),
      sec('c1-s3', 'Chương 3: Cơ sở dữ liệu PostgreSQL, Prisma & S3 Storage', 3, [
        ['[Video] Thiết kế Schema Prisma, Migration & Seed Data chuẩn nghiệp vụ', 40],
        ['[Lab Code] Tích hợp PostgreSQL Full-Text Search & Cursor Pagination', 38],
        ['[Video] Upload & tải tài liệu an toàn với S3 Presigned URL', 30],
      ]),
      sec('c1-s4', 'Chương 4: Kiểm thử, Bảo mật & Triển khai Production', 4, [
        ['[Lab Code] Viết Integration Test API với Vitest & Supertest', 35],
        ['[Bài đọc & Quiz] Bảo mật Helmet, CORS, CSRF, Chống XSS & SQL Injection', 25],
        ['[Video] Đóng gói Docker Compose & thiết lập CI/CD GitHub Actions', 32],
      ]),
    ],
  },
  {
    id: 'c2',
    slug: 'cau-truc-du-lieu-giai-thuat-cpp',
    title: 'Chinh phục Cấu trúc dữ liệu & Giải thuật nâng cao — Luyện thi ICPC / Big Tech',
    description:
      'Làm chủ 150 bài toán kinh điển: Cây phân đoạn (Segment Tree, Fenwick), Đồ thị nâng cao (Dijkstra, Tarjan, Luồng cực đại), Quy hoạch động trạng thái bitmask/trên cây và chiến thuật thi đấu ACM-ICPC.',
    instructor: 'Lê Bảo Long',
    instructorRole: 'ACM-ICPC Asia Finalist · Senior SWE',
    category: 'Thuật toán & ICPC',
    price: 349000,
    originalPrice: 850000,
    rating: 4.98,
    ratingCount: 2410,
    students: 6150,
    hours: 48,
    lessonsCount: 10,
    labs: 150,
    level: 'Nâng cao',
    tags: ['C++', 'DSA', 'ICPC', 'Graph', 'Dynamic Programming'],
    certificate: true,
    sections: [
      sec('c2-s1', 'Chương 1: Cấu trúc dữ liệu cây & Truy vấn đoạn', 1, [
        ['[Video] Cây tìm kiếm nhị phân cân bằng AVL & Red-Black Tree', 35, true],
        ['[Lab Code] Segment Tree & Lazy Propagation trên C++20', 45, true],
        ['[Lab Code] Fenwick Tree (Binary Indexed Tree) & Ứng dụng nghịch thế', 35],
      ]),
      sec('c2-s2', 'Chương 2: Thuật toán Đồ thị chuyên sâu', 2, [
        ['[Video] Đường đi ngắn nhất: Dijkstra Min-Heap, Bellman-Ford & Floyd-Warshall', 40, true],
        ['[Lab Code] Cây khung nhỏ nhất Kruskal (DSU) & Thành phần liên thông mạnh Tarjan', 45],
        ['[Quiz] Phân tích độ phức tạp thời gian & bộ nhớ các thuật toán đồ thị', 20],
      ]),
      sec('c2-s3', 'Chương 3: Quy hoạch động (Dynamic Programming) nâng cao', 3, [
        ['[Video] Quy hoạch động trên cây (Tree DP) & Đường kính cây', 38],
        ['[Lab Code] Quy hoạch động trạng thái Bitmask (TSP & Bài toán ghép cặp)', 42],
        ['[Lab Code] Quy hoạch động chữ số (Digit DP) & Tối ưu hoá Bao lồi (CHT)', 50],
        ['[Thi thử] Mock Test ICPC 3 bài lập trình chấm tự động trên Judge0', 90],
      ]),
    ],
  },
  {
    id: 'c3',
    slug: 'microservices-distributed-systems-go-grpc-kafka',
    title: 'Kiến trúc Microservices & Hệ thống phân tán với Go, gRPC và Kafka',
    description:
      'Thiết kế hệ thống chịu tải cao: phân tách Bounded Context (DDD), giao tiếp nội bộ gRPC & Protobuf, kiến trúc hướng sự kiện với Apache Kafka, xử lý giao dịch phân tán Saga Pattern và quan sát hệ thống với Prometheus/Grafana.',
    instructor: 'KTS. Lê Hoàng Việt',
    instructorRole: 'Principal Solutions Architect',
    category: 'Backend & Microservices',
    price: 299000,
    originalPrice: 750000,
    rating: 4.92,
    ratingCount: 1215,
    students: 2340,
    hours: 38,
    lessonsCount: 9,
    labs: 45,
    level: 'Nâng cao',
    tags: ['Go', 'gRPC', 'Kafka', 'Microservices', 'Distributed Systems'],
    certificate: true,
    sections: [
      sec('c3-s1', 'Chương 1: Nền tảng Microservices & Lập trình đồng thời trong Go', 1, [
        ['[Video] Phân tách Monolith sang Microservices theo Domain-Driven Design', 30, true],
        ['[Lab Code] Goroutines, Channels, Context Timeout & Worker Pool trong Go', 40, true],
        ['[Video] Thiết kế hợp đồng giao tiếp với Protocol Buffers & gRPC Streaming', 35],
      ]),
      sec('c3-s2', 'Chương 2: Event-Driven Architecture & Giao dịch phân tán', 2, [
        ['[Video] Kiến trúc Kafka: Partition, Consumer Group & Đảm bảo thứ tự thông điệp', 35],
        ['[Lab Code] Triển khai Saga Pattern (Orchestration vs Choreography) & Outbox Pattern', 45],
        ['[Bài đọc & Quiz] Idempotency Key & Chống xử lý trùng lặp trong Webhook/Consumer', 25],
      ]),
      sec('c3-s3', 'Chương 3: Khả năng phục hồi (Resilience) & Observability', 3, [
        ['[Video] Circuit Breaker, Rate Limiting, Bulkhead & Retry với Exponential Backoff', 32],
        ['[Lab Code] Distributed Tracing với OpenTelemetry, Jaeger & Metrics Prometheus', 38],
        ['[Đồ án] Xây dựng hệ thống Đặt hàng – Thanh toán – Cấp quyền học trực tuyến', 60],
      ]),
    ],
  },
  {
    id: 'c4',
    slug: 'fullstack-web-nextjs15-typescript-tailwind-postgresql',
    title: 'Fullstack Web hiện đại với Next.js 15, TypeScript, Tailwind & PostgreSQL',
    description:
      'Làm chủ App Router, React Server Components, Server Actions, xác thực bảo mật, tối ưu Core Web Vitals và thực hành xây dựng 2 đồ án thực tế hoàn chỉnh.',
    instructor: 'Đặng Nhật Minh',
    instructorRole: 'Lead Frontend Engineer',
    category: 'Frontend & Fullstack',
    price: 279000,
    originalPrice: 650000,
    rating: 4.88,
    ratingCount: 985,
    students: 3120,
    hours: 32,
    lessonsCount: 8,
    labs: 20,
    level: 'Trung cấp',
    tags: ['Next.js', 'TypeScript', 'Tailwind CSS', 'React'],
    certificate: true,
    sections: [
      sec('c4-s1', 'Chương 1: Next.js App Router & Rendering Patterns', 1, [
        ['[Video] Nested Layouts, Dynamic Routes, Loading UI & Error Boundaries', 25, true],
        ['[Video] React Server Components (RSC) vs Client Components chuyên sâu', 30, true],
        ['[Lab Code] Streaming SSR với Suspense & Tối ưu hoá bộ nhớ đệm (Caching)', 35],
      ]),
      sec('c4-s2', 'Chương 2: Data Fetching, Mutation & Bảo mật', 2, [
        ['[Video] Tích hợp Prisma ORM & Connection Pooling trên môi trường Serverless', 32],
        ['[Lab Code] Validation hai chiều với Zod & Xử lý Form phức tạp', 30],
        ['[Video] Authentication, Middleware Route Guards & Phân quyền RBAC', 28],
      ]),
      sec('c4-s3', 'Chương 3: Tối ưu hiệu năng & Triển khai', 3, [
        ['[Bài đọc & Quiz] Tối ưu LCP, CLS, INP & SEO Metadata động', 22],
        ['[Đồ án] Xây dựng cổng học liệu & chia sẻ Code Snippet cho sinh viên', 55],
      ]),
    ],
  },
  {
    id: 'c5',
    slug: 'devops-docker-kubernetes-cicd-aws',
    title: 'DevOps thực chiến: Docker, Kubernetes, CI/CD Pipeline & Hạ tầng AWS',
    description:
      '25 bài lab hạ tầng thực tế: tối ưu hoá Container, vận hành cụm Kubernetes, tự động hoá hạ tầng với Terraform, bảo mật AWS IAM/VPC và xây dựng luồng CI/CD zero-downtime.',
    instructor: 'Vũ Kiên Cường',
    instructorRole: 'DevOps & Cloud Infrastructure Lead',
    category: 'DevOps & Cloud',
    price: 399000,
    originalPrice: 920000,
    rating: 4.94,
    ratingCount: 1510,
    students: 2740,
    hours: 40,
    lessonsCount: 9,
    labs: 25,
    level: 'Nâng cao',
    tags: ['Docker', 'Kubernetes', 'AWS', 'CI/CD', 'Terraform'],
    certificate: true,
    sections: [
      sec('c5-s1', 'Chương 1: Container hoá & Bảo mật Sandbox', 1, [
        ['[Video] Kiến trúc Linux Namespaces, cgroups & Tối ưu Multi-stage Dockerfile', 28, true],
        ['[Lab Code] Dựng môi trường Dev với Docker Compose: Postgres, Redis, MinIO & Judge0', 35, true],
        ['[Bài đọc & Quiz] Bảo mật Container: Non-root user, Read-only FS & Cô lập mạng', 25],
      ]),
      sec('c5-s2', 'Chương 2: Điều phối Container với Kubernetes (K8s)', 2, [
        ['[Video] Pod, Deployment, Service, Ingress & Quản lý cấu hình ConfigMap/Secret', 38],
        ['[Lab Code] Tự động co giãn ngang (HPA) cho Worker chấm bài thi lập trình', 42],
        ['[Video] Đóng gói và quản lý phiên bản ứng dụng với Helm Charts', 30],
      ]),
      sec('c5-s3', 'Chương 3: Infrastructure as Code & CI/CD Tự động', 3, [
        ['[Lab Code] Thiết kế GitHub Actions Pipeline: Lint → Test → Build Image → Deploy', 35],
        ['[Video] Khởi tạo hạ tầng AWS VPC, ECS/EKS, RDS & S3 bằng Terraform', 40],
        ['[Lab Code] Giám sát tập trung với Prometheus, Grafana & Cảnh báo Alertmanager', 35],
      ]),
    ],
  },
  {
    id: 'c6',
    slug: 'ai-deep-learning-pytorch-llms-rag',
    title: 'Trí tuệ nhân tạo ứng dụng: Deep Learning với PyTorch, LLMs & Hệ thống RAG',
    description:
      'Từ nền tảng mạng nơ-ron sâu, Transformer, kỹ thuật Prompt Engineering có cấu trúc đến xây dựng hệ thống Retrieval-Augmented Generation (RAG) phục vụ giáo dục cá nhân hoá.',
    instructor: 'TS. Phạm Thu Hà',
    instructorRole: 'Giảng viên & Nghiên cứu viên AI',
    category: 'Data Science & AI',
    price: 459000,
    originalPrice: 990000,
    rating: 4.91,
    ratingCount: 1120,
    students: 1950,
    hours: 35,
    lessonsCount: 9,
    labs: 18,
    level: 'Nâng cao',
    tags: ['PyTorch', 'LLM', 'RAG', 'Python', 'AI'],
    certificate: true,
    sections: [
      sec('c6-s1', 'Chương 1: Nền tảng Học sâu (Deep Learning) với PyTorch', 1, [
        ['[Video] Tensor, Autograd & Xây dựng mạng Nơ-ron đa tầng từ đầu', 30, true],
        ['[Lab Code] Huấn luyện mô hình phân loại, Regularization & Chống Overfitting', 35, true],
        ['[Video] Kiến trúc Attention & Transformer — Nền tảng của các mô hình ngôn ngữ lớn', 40],
      ]),
      sec('c6-s2', 'Chương 2: Tích hợp LLM API & Sinh dữ liệu có cấu trúc', 2, [
        ['[Video] Kỹ thuật Prompt Engineering & Ép kiểu đầu ra JSON theo Zod/Pydantic Schema', 32],
        ['[Lab Code] Xây dựng AI Service sinh bộ câu hỏi ôn tập theo Hồ sơ năng lực (SkillProfile)', 45],
        ['[Bài đọc & Quiz] Phòng chống Prompt Injection, Kiểm soát Quota & Cache giảm chi phí', 25],
      ]),
      sec('c6-s3', 'Chương 3: Xây dựng hệ thống RAG trên Giáo trình Đại học', 3, [
        ['[Video] Bóc tách tài liệu PDF/Slide, Chunking Strategy & Vector Embeddings', 35],
        ['[Lab Code] Tìm kiếm ngữ nghĩa với PostgreSQL pgvector & Tái xếp hạng (Reranking)', 40],
        ['[Đồ án] Xây dựng AI Mentor gợi ý lộ trình học bổ trợ khi sinh viên chưa đạt Milestone', 50],
      ]),
    ],
  },
  {
    id: 'c7',
    slug: 'co-so-du-lieu-quan-he-toi-uu-sql-postgresql',
    title: 'Cơ sở dữ liệu quan hệ & Tối ưu hoá SQL thực chiến với PostgreSQL',
    description:
      'Làm chủ thiết kế lược đồ ERD, chuẩn hoá dữ liệu 1NF–BCNF, viết truy vấn SQL phức tạp (Window Functions, CTE), cơ chế đánh chỉ mục B-Tree/GIN và xử lý giao dịch ACID.',
    instructor: 'TS. Nguyễn Văn An',
    instructorRole: 'Giảng viên Cơ sở dữ liệu',
    category: 'Data Science & AI',
    price: 199000,
    originalPrice: 450000,
    rating: 4.86,
    ratingCount: 890,
    students: 5450,
    hours: 24,
    lessonsCount: 8,
    labs: 16,
    level: 'Cơ bản',
    tags: ['SQL', 'PostgreSQL', 'ERD', 'Database Design'],
    certificate: true,
    sections: [
      sec('c7-s1', 'Chương 1: Mô hình Quan hệ, ERD & Chuẩn hoá dữ liệu', 1, [
        ['[Video] Thiết kế sơ đồ Thực thể – Liên kết (ERD) cho hệ thống học trực tuyến', 28, true],
        ['[Bài đọc & Quiz] Phụ thuộc hàm & Chuẩn hoá 1NF, 2NF, 3NF, BCNF', 30, true],
        ['[Lab Code] Khai báo DDL, Ràng buộc toàn vẹn (PK, FK, Unique, Check) trên PostgreSQL', 32],
      ]),
      sec('c7-s2', 'Chương 2: Truy vấn SQL nâng cao & Phân tích dữ liệu', 2, [
        ['[Video] JOIN đa bảng, Subqueries, Common Table Expressions (CTE) & Đệ quy', 35],
        ['[Lab Code] Window Functions: ROW_NUMBER, RANK, DENSE_RANK & Tính bảng xếp hạng XP', 38],
      ]),
      sec('c7-s3', 'Chương 3: Tối ưu hoá Index, Full-Text Search & Transaction', 3, [
        ['[Video] Cấu trúc B-Tree Index, Hash Index, GIN Index & Đọc hiểu EXPLAIN ANALYZE', 35],
        ['[Lab Code] Triển khai tìm kiếm toàn văn (tsvector / tsquery) cho thư viện tài liệu', 30],
        ['[Video] Giao dịch ACID, Mức cô lập (Isolation Levels) & Phòng tránh Deadlock', 32],
      ]),
    ],
  },
  {
    id: 'c8',
    slug: 'he-dieu-hanh-linux-lap-trinh-da-luong-c-pthread',
    title: 'Hệ điều hành Linux & Lập trình song song đa luồng (C / POSIX Threads)',
    description:
      'Hiểu sâu bản chất Hệ điều hành: vòng đời tiến trình, lập lịch CPU, cấp phát bộ nhớ ảo, giao tiếp liên tiến trình (IPC) và lập trình đa luồng an toàn với Mutex/Semaphore.',
    instructor: 'TS. Trần Minh Tuấn',
    instructorRole: 'Giảng viên Khoa học Máy tính · HUST',
    category: 'Thuật toán & ICPC',
    price: 249000,
    originalPrice: 600000,
    rating: 4.87,
    ratingCount: 645,
    students: 2130,
    hours: 28,
    lessonsCount: 8,
    labs: 14,
    level: 'Trung cấp',
    tags: ['C', 'POSIX', 'Linux', 'Operating Systems', 'Multithreading'],
    certificate: true,
    sections: [
      sec('c8-s1', 'Chương 1: Quản lý Tiến trình, Luồng & Lập lịch CPU', 1, [
        ['[Video] Kiến trúc Kernel/User Space, System Calls & Tạo tiến trình với fork/exec', 30, true],
        ['[Lab Code] Lập trình đa luồng với thư viện pthread trên Linux (GCC)', 35, true],
        ['[Bài đọc & Quiz] Các thuật toán lập lịch CPU: FCFS, SJF, Round Robin & Priority', 25],
      ]),
      sec('c8-s2', 'Chương 2: Đồng bộ hoá & Phòng chống Deadlock', 2, [
        ['[Video] Race Condition, Critical Section & Cơ chế khoá Mutex / Spinlock', 32],
        ['[Lab Code] Giải bài toán Producer–Consumer & Dining Philosophers bằng Semaphore', 40],
        ['[Video] 4 điều kiện Coffman gây Deadlock & Thuật toán nhà băng (Banker’s Algorithm)', 30],
      ]),
      sec('c8-s3', 'Chương 3: Quản lý Bộ nhớ ảo & Hệ thống File', 3, [
        ['[Video] Phân trang (Paging), Bảng trang, TLB & Thuật toán thay thế trang LRU', 30],
        ['[Lab Code] Cơ chế cô lập tiến trình (Namespaces, Resource Limits) trong Code Sandbox', 35],
      ]),
    ],
  },
  {
    id: 'c9',
    slug: 'lap-trinh-huong-doi-tuong-java21-solid-design-patterns',
    title: 'Lập trình hướng đối tượng với Java 21, SOLID & Design Patterns',
    description:
      'Nắm vững tư duy OOP chuẩn công nghiệp: 4 tính chất cốt lõi, Collections, Generics, Streams API, áp dụng 5 nguyên lý SOLID và các Design Pattern phổ biến vào dự án thực tế.',
    instructor: 'TS. Trần Minh Tuấn',
    instructorRole: 'Giảng viên Khoa học Máy tính · HUST',
    category: 'Frontend & Fullstack',
    price: 229000,
    originalPrice: 550000,
    rating: 4.84,
    ratingCount: 775,
    students: 3940,
    hours: 30,
    lessonsCount: 8,
    labs: 16,
    level: 'Cơ bản',
    tags: ['Java', 'OOP', 'SOLID', 'Design Patterns'],
    certificate: true,
    sections: [
      sec('c9-s1', 'Chương 1: Nền tảng OOP cốt lõi trong Java', 1, [
        ['[Video] Lớp, Đối tượng, Constructor, Tham chiếu bộ nhớ Stack vs Heap', 25, true],
        ['[Video] Đóng gói (Encapsulation), Kế thừa (Inheritance) & Đa hình (Polymorphism)', 30, true],
        ['[Lab Code] Phân biệt Abstract Class vs Interface qua bài toán Hệ thống thanh toán', 35],
      ]),
      sec('c9-s2', 'Chương 2: Java Collections, Generics & Xử lý Ngoại lệ', 2, [
        ['[Video] Cấu trúc bên trong ArrayList, LinkedList, HashMap & TreeMap', 32],
        ['[Lab Code] Xử lý dữ liệu hàm với Java Streams API, Lambda & Optional', 35],
      ]),
      sec('c9-s3', 'Chương 3: Nguyên lý thiết kế SOLID & Design Patterns', 3, [
        ['[Video] Phân tích 5 nguyên lý SOLID và kỹ thuật Refactoring code bẩn', 30],
        ['[Lab Code] Cài đặt Factory Method, Singleton, Strategy & Observer Pattern', 40],
        ['[Đồ án] Thiết kế module Quản lý Khoá học & Cấp chứng nhận tự động bằng Java', 45],
      ]),
    ],
  },
  {
    id: 'c10',
    slug: 'thiet-ke-backend-api-bao-mat-cong-thanh-toan-vnpay-stripe',
    title: 'Thiết kế Backend API Bảo mật & Tích hợp Cổng Thanh toán (VNPay / Stripe)',
    description:
      'Xây dựng hệ thống thanh toán và quản lý gói dịch vụ (Subscription & Enrollment): xác thực chữ ký Webhook, xử lý Idempotency Key, chống Replay Attack và ghi nhận AuditLog đối soát.',
    instructor: 'ThS. Tạ Quang Bảo',
    instructorRole: 'Giảng viên Hệ thống Thông tin · HUST',
    category: 'Backend & Microservices',
    price: 329000,
    originalPrice: 780000,
    rating: 4.93,
    ratingCount: 620,
    students: 1840,
    hours: 26,
    lessonsCount: 7,
    labs: 14,
    level: 'Trung cấp',
    tags: ['Node.js', 'Payment Webhook', 'Security', 'PostgreSQL'],
    certificate: true,
    sections: [
      sec('c10-s1', 'Chương 1: Mô hình Đơn hàng, Gói dịch vụ & Quyền học tập', 1, [
        ['[Video] Thiết kế tách biệt bảng Subscription (FREE/PREMIUM) và Enrollment khoá học', 28, true],
        ['[Video] Vòng đời đơn hàng (PENDING → PAID / FAILED) & Không tin tưởng FE Redirect', 30, true],
      ]),
      sec('c10-s2', 'Chương 2: Bảo mật Webhook & Xử lý Giao dịch Đồng thời', 2, [
        ['[Lab Code] Xác thực chữ ký HMAC-SHA256 từ cổng thanh toán & Kiểm tra Timestamp', 38],
        ['[Lab Code] Xử lý Webhook lặp lại với Idempotency Key & Database Transaction', 40],
        ['[Bài đọc & Quiz] Xử lý ngoại lệ khi Subscription hết hạn giữa phiên làm việc', 22],
      ]),
      sec('c10-s3', 'Chương 3: Audit Log, Đối soát & Quản trị Hệ thống', 3, [
        ['[Video] Ghi nhận AuditLog cho mọi thao tác nâng/hạ gói, cấp quyền và hoàn tiền', 28],
        ['[Lab Code] Xây dựng API thống kê doanh thu, quota sử dụng và báo cáo vận hành', 35],
      ]),
    ],
  },
];

async function upsertSeedCourse(
  prisma: PrismaClient,
  c: SeedCourseInput,
  instructorId: string
): Promise<void> {
  const level = mapSeedCourseLevel(c.level);

  const slugConflict = await prisma.course.findUnique({
    where: { slug: c.slug },
    select: { id: true },
  });
  if (slugConflict && slugConflict.id !== c.id) {
    await prisma.course.update({
      where: { id: slugConflict.id },
      data: { slug: `${c.slug}-legacy-${slugConflict.id.slice(-4)}` },
    });
  }

  const course = await prisma.course.upsert({
    where: { id: c.id },
    update: {
      slug: c.slug,
      title: c.title,
      description: c.description,
      instructorId,
      instructorName: c.instructor,
      instructorRole: c.instructorRole,
      category: c.category,
      price: c.price,
      originalPrice: c.originalPrice,
      rating: c.rating,
      ratingCount: c.ratingCount,
      studentsCount: c.students,
      hours: c.hours,
      labsCount: c.labs,
      level,
      status: CourseStatus.PUBLISHED,
      tags: c.tags,
      certificate: c.certificate,
    },
    create: {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      instructorId,
      instructorName: c.instructor,
      instructorRole: c.instructorRole,
      category: c.category,
      price: c.price,
      originalPrice: c.originalPrice,
      rating: c.rating,
      ratingCount: c.ratingCount,
      studentsCount: c.students,
      hours: c.hours,
      labsCount: c.labs,
      level,
      status: CourseStatus.PUBLISHED,
      tags: c.tags,
      certificate: c.certificate,
    },
  });

  for (const s of c.sections) {
    await prisma.section.upsert({
      where: { id: s.id },
      update: { title: s.title, orderIndex: s.order },
      create: {
        id: s.id,
        courseId: course.id,
        title: s.title,
        orderIndex: s.order,
      },
    });

    for (const l of s.lessons) {
      await prisma.lesson.upsert({
        where: { id: l.id },
        update: {
          title: l.title,
          durationMin: l.durationMin,
          isFreePreview: l.free,
          orderIndex: l.order,
        },
        create: {
          id: l.id,
          sectionId: s.id,
          title: l.title,
          durationMin: l.durationMin,
          isFreePreview: l.free,
          orderIndex: l.order,
          contentMarkdown: `### ${l.title}\nNội dung thực hành và tài liệu hướng dẫn cho bài học **${l.title}**.`,
        },
      });
    }
  }
}

export async function seedAllCourses(
  prisma: PrismaClient,
  defaultInstructorId?: string,
  instructorIdByName: Record<string, string> = {}
): Promise<void> {
  let fallbackId = defaultInstructorId;
  if (!fallbackId) {
    const fallbackInstructor = await prisma.user.findFirst({
      where: { role: { in: ['LECTURER', 'ADMIN'] } },
      select: { id: true },
    });
    if (!fallbackInstructor) {
      throw new Error('Cannot seed courses without an existing LECTURER or ADMIN user');
    }
    fallbackId = fallbackInstructor.id;
  }

  for (const c of SEED_COURSES_DATA) {
    const mappedInstructorId = instructorIdByName[c.instructor] ?? fallbackId;
    await upsertSeedCourse(prisma, c, mappedInstructorId);
  }

  console.log(`✓ Seeded ${SEED_COURSES_DATA.length} courses (c1–c10) with sections & lessons`);
}

export async function seedMissingCourses(
  prisma: PrismaClient,
  defaultInstructorId: string,
  instructorIdByName: Record<string, string> = {}
): Promise<number> {
  const existing = await prisma.course.findMany({
    where: { id: { in: SEED_COURSES_DATA.map((c) => c.id) } },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((c) => c.id));
  const missing = SEED_COURSES_DATA.filter((c) => !existingIds.has(c.id));

  for (const c of missing) {
    const mappedInstructorId = instructorIdByName[c.instructor] ?? defaultInstructorId;
    await upsertSeedCourse(prisma, c, mappedInstructorId);
  }

  if (missing.length > 0) {
    console.log(
      `✓ Seeded ${missing.length} additional course(s) (${missing.map((c) => c.id).join(', ')})`
    );
  }
  return missing.length;
}

import type { CodeSnippet } from '@devstudy/shared';

export const SNIPPETS: CodeSnippet[] = [
  {
    id: 's-c',
    title: 'hello_sum.c',
    language: 'c',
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
    createdAt: '2026-12-03',
    lastRunStatus: 'AC',
  },
  {
    id: 's-cpp',
    title: 'array_sum.cpp',
    language: 'cpp',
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
    createdAt: '2026-12-03',
    lastRunStatus: 'AC',
  },
  {
    id: 's-py',
    title: 'sum_numbers.py',
    language: 'python',
    code: `nums = [1, 2, 3, 4, 5]
print("Sum =", sum(nums))`,
    isPublic: true,
    createdAt: '2026-12-03',
    lastRunStatus: 'AC',
  },
];

export const QUICKSORT_CPP = `#include <iostream>
#include <vector>
#include <utility>
using namespace std;
// DevStudy Hub • Sandbox C++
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

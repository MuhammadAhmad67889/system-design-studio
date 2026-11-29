import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAllLessons, getLesson } from "@/lib/content";
import { LessonView } from "@/components/learn/LessonView";

export function generateStaticParams() {
  return getAllLessons().map((lesson) => ({ lessonId: lesson.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}): Promise<Metadata> {
  const { lessonId } = await params;
  const lesson = getLesson(lessonId);
  if (!lesson) return { title: "Lesson not found | System Design Studio" };
  return {
    title: `Lesson ${lesson.number}: ${lesson.title} | System Design Studio`,
    description: lesson.intro,
  };
}

export default async function LessonPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  const lesson = getLesson(lessonId);
  if (!lesson) notFound();

  return <LessonView lessonId={lesson.id} />;
}

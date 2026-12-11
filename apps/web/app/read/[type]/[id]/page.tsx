import { notFound } from "next/navigation";
import { loadArticle, listArticleIds, pickWordsFor, toReaderArticle } from "@/lib/content";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { ArticleReader } from "@/components/reader/article-reader";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  const ids = listArticleIds();
  return ids.map((id) => {
    const type = id.startsWith("podcast-") ? "podcast" : id.startsWith("blog-") ? "blog" : "tweet";
    return { type, id };
  });
}

export default async function ReadPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { id } = await params;
  const article = loadArticle(id);
  if (!article) notFound();
  // Only ship the words this article references and strip pre-computed tokens.
  const words = pickWordsFor([article]);
  const readerArticle = toReaderArticle(article);

  return (
    <>
      <SiteHeader />
      <ArticleReader article={readerArticle} words={words} />
      <SiteFooter />
    </>
  );
}

// The downloads of the ontology gallery, such as ontologies/all.zip (site/src/ontology-downloads.ts).
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export async function getStaticPaths() {
  return (await getCollection('ontologies')).map(({ id, data }) => ({ params: { file: id }, props: { content: data.content } }));
}

export const GET: APIRoute<{ content: string }> = ({ params, props }) =>
  new Response(Buffer.from(props.content, 'base64'), { headers: { 'Content-Type': params.file!.endsWith('.zip') ? 'application/zip' : 'text/markdown; charset=utf-8' } });

import Markdown from "markdown-to-jsx";
import { getPostContent, getSlugParams } from "../../components/PostsService";

export const generateStaticParams = async () => {
    return getSlugParams();
}
const PostPage = (props: any) => {
    const slug = props.params.slug;
    const post = getPostContent(slug);
    
    return (
        <div>
            <div className="my-12 text-center">
                <h1 className="text-2xl text-slate-600" >{post.data.title}</h1>
                <p className="mt-2 text-slate-400">{post.data.date}</p>
            </div>
           <article className="prose">
            <Markdown>{post.content}</Markdown>
           </article>
        </div>
    )
}

export default PostPage;
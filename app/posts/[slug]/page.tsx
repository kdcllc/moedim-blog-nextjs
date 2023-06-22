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
            <div>
                <h1>{post.data.title}</h1>
                <p>{post.data.date}</p>
            </div>
           <article>
            <Markdown>{post.content}</Markdown>
           </article>
        </div>
    )
}

export default PostPage;
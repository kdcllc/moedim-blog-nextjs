import PostPreview from "./components/PostPreview";
import {getPostMetadata} from "./components/PostsService";

const HomePage = () => {

    const postsMetaData = getPostMetadata();

    const postsPreview = postsMetaData.map((post) =>(
      <PostPreview key={post.slug} {...post} />
    ));

    return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{postsPreview}</div>
    )
}

export default HomePage;
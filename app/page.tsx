import PostPreview from "./components/PostPreview";
import {getPostMetadata} from "./components/PostsService";

const HomePage = () => {

    const postsMetaData = getPostMetadata();

    const postsPreview = postsMetaData.map((post) =>(
      <PostPreview key={post.slug} {...post} />
    ));

    return (
            <div>{postsPreview}</div>
    )
}

export default HomePage;
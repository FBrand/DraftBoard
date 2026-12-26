import useUrlParam from './useUrlParam';
import { listBoards } from '../utils/boardRegistry';

/**
 * The board Draft and UDFA show, kept in the address. Choosing another changes
 * it in place: nothing is reloaded in the middle of a show.
 */
export default function useBoardChoice() {
    const [slug, setSlug] = useUrlParam('board', '');
    const boards = listBoards();
    const active = boards.find(b => (slug ? b.slug === slug : b.order === 0));
    return { boards, activeId: active?.id ?? null, choose: board => setSlug(board.slug) };
}

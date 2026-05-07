import { Router, type IRouter } from "express";
import healthRouter from "./health";
import transcribeRouter from "./transcribe";
import megaBrowseRouter from "./mega-browse";

const router: IRouter = Router();

router.use(healthRouter);
router.use(transcribeRouter);
router.use(megaBrowseRouter);

export default router;

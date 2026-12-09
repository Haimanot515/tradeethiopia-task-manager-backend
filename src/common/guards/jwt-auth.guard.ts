import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';

import { Session, SessionDocument } from '../../database/schemas/session.schema';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectModel(Session.name) private readonly sessions: Model<SessionDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const [type, token] = String(req.headers?.authorization ?? '').split(' ');

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('missing_token');
    }

    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('invalid_token');
    }

    if (!isValidObjectId(payload.sub) || !isValidObjectId(payload.sid)) {
      throw new UnauthorizedException('invalid_token');
    }

    // The session is the revocation switch: logout, password reset and refresh rotation all end it.
    const session = await this.sessions
      .findOne({
        _id: new Types.ObjectId(payload.sid),
        userId: new Types.ObjectId(payload.sub),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
      .select('_id')
      .lean();

    if (!session) {
      throw new UnauthorizedException('session_expired_or_invalid');
    }

    req.user = { id: payload.sub, sessionId: payload.sid };
    return true;
  }
}

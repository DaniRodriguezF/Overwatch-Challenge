import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FriendDetailPage } from './friend-detail.page';

describe('FriendDetailPage', () => {
  let component: FriendDetailPage;
  let fixture: ComponentFixture<FriendDetailPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(FriendDetailPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
